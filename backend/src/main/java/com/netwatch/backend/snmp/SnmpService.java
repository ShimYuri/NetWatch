package com.netwatch.backend.snmp;

import com.netwatch.backend.device.*;
import com.netwatch.backend.discovery.*;
import com.netwatch.backend.localnetwork.LocalNetworkInventory;
import com.netwatch.backend.snmp.SnmpModels.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SnmpService {
  private final DeviceRepository devices;
  private final SnmpRepository repository;
  private final SnmpProperties properties;
  private final SnmpStore store;
  private final SnmpReader reader;
  private final LocalNetworkInventory network;
  private final DiscoveryNetworkReader routes;
  private final AtomicBoolean busy = new AtomicBoolean();

  @Value("${netwatch.snmp.scheduling-enabled:true}")
  boolean scheduling;

  public SnmpService(
      DeviceRepository devices,
      SnmpRepository repository,
      SnmpProperties properties,
      SnmpStore store,
      SnmpReader reader,
      LocalNetworkInventory network,
      DiscoveryNetworkReader routes) {
    this.devices = devices;
    this.repository = repository;
    this.properties = properties;
    this.store = store;
    this.reader = reader;
    this.network = network;
    this.routes = routes;
  }

  private Device device(long id) {
    return devices
        .findByIdAndDeletedFalse(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "장비를 찾을 수 없습니다."));
  }

  private Map.Entry<String, SnmpProperties.Profile> profile(long id) {
    var matches =
        properties.getProfiles().entrySet().stream()
            .filter(
                e -> e.getKey().matches("[a-zA-Z0-9_-]{1,40}") && e.getValue().getDeviceId() == id)
            .toList();
    return matches.size() == 1 ? matches.getFirst() : null;
  }

  // 승인 당시 IP·프로필과 현재 장비를 함께 대조한다. 설정 변경은 새 승인으로 취급한다.
  private boolean approved(Device d, Map.Entry<String, SnmpProperties.Profile> p, SnmpEnrollment e) {
    return d != null
        && d.getCollectionMode() == CollectionMode.PING
        && d.isSnmpEnabled()
        && e != null
        && e.enabled
        && p != null
        && p.getValue().ready()
        && Objects.equals(p.getKey(), e.profileId)
        && Objects.equals(e.expectedIp, d.getIpAddress())
        && Objects.equals(e.expectedIp, p.getValue().getExpectedIp());
  }

  public View view(long id) {
    var d = device(id);
    var p = profile(id);
    var scope = DiscoveryScope.from(network.current());
    var e = repository.findById(id).orElse(null);
    boolean ready =
        p != null
            && p.getValue().ready()
            && p.getValue().getExpectedIp().equals(d.getIpAddress())
            && d.getCollectionMode() == CollectionMode.PING;
    boolean enabled = e != null && e.enabled && d.isSnmpEnabled();
    State state =
        !enabled
            ? State.NOT_CONFIGURED
            : !approved(d, p, e)
                    || !scope.fingerprint().equals(e.networkFingerprint)
                    || e.lastCheckedAt == null
                    || e.lastCheckedAt.isBefore(Instant.now().minusSeconds(30))
                ? State.STALE
                : e.status;
    return new View(
        id,
        e == null || e.version == null ? 0 : e.version,
        state,
        enabled,
        ready,
        p == null ? null : p.getKey(),
        p == null ? null : p.getValue().getVersion(),
        d.getIpAddress(),
        scope.fingerprint(),
        e == null ? null : e.approvedAt,
        e == null ? null : e.lastCheckedAt,
        e == null ? null : e.sysDescr,
        e == null ? null : e.uptimeTicks,
        e == null ? null : e.errorCode,
        "SNMP 실패는 장비 고장을 확정하지 않습니다. V3는 SHA-256/AES-128 authPriv, V2C는 별도 허용 시 평문 읽기 전용입니다."
            + " CPU·메모리는 수집 미지원입니다.");
  }

  public View enable(
      long id, String profileId, String expectedIp, String fingerprint, boolean approved) {
    var d = device(id);
    var p = profile(id);
    if (!approved || p == null || !p.getKey().equals(profileId) || !p.getValue().ready())
      throw problem(HttpStatus.BAD_REQUEST, "서버의 SNMP 프로필과 명시적 수집 승인이 필요합니다.");
    var scope = DiscoveryScope.from(network.current());
    if (!scope.fingerprint().equals(fingerprint)
        || !d.getIpAddress().equals(expectedIp)
        || !p.getValue().getExpectedIp().equals(expectedIp))
      throw problem(HttpStatus.CONFLICT, "장비 주소 또는 네트워크가 변경됐습니다. 다시 승인하세요.");
    validateScope(scope, expectedIp);
    store.approve(id, profileId, expectedIp, fingerprint);
    return collect(id);
  }

  private void validateScope(DiscoveryScope scope, String ip) {
    try {
      if (!scope.passiveAllowed()
          || !Ipv4Subnet.parse(scope.passiveCidr()).host(ip)
          || ip.equals(scope.network().ipv4())) throw new IllegalArgumentException();
      var snapshot = routes.routes();
      DiscoveryRouteGuard.requireDefaultRoute(scope, snapshot);
      DiscoveryRouteGuard.requireTargetOnLink(scope, ip, snapshot);
      if (!routes.interfaceMatches(scope)) throw new IllegalArgumentException();
    } catch (Exception ex) {
      throw problem(HttpStatus.CONFLICT, "현재 직접 연결된 사설 LAN의 승인된 원격 장비만 SNMP로 수집합니다.");
    }
  }

  public View collect(long id) {
    if (!busy.compareAndSet(false, true)) throw problem(HttpStatus.CONFLICT, "SNMP 수집이 진행 중입니다.");
    try {
      var d = device(id);
      var p = profile(id);
      var e = repository.findById(id).orElse(null);
      if (!approved(d, p, e))
        throw problem(HttpStatus.CONFLICT, "유효한 장비별 수집 승인이 필요합니다.");
      var scope = DiscoveryScope.from(network.current());
      if (!scope.fingerprint().equals(e.networkFingerprint))
        throw problem(HttpStatus.CONFLICT, "네트워크 변경 후에는 다시 승인해야 합니다.");
      validateScope(scope, d.getIpAddress());
      // GET/GETBULK마다 장비 변경·승인 취소·더 구체적인 VPN 경로까지 재확인한다.
      Runnable guard = () -> {
        var current = repository.findById(id).orElse(null);
        var currentDevice = devices.findByIdAndDeletedFalse(id).orElse(null);
        if (!approved(currentDevice, profile(id), current)
            || !Objects.equals(current.approvedAt, e.approvedAt)
            || !scope.fingerprint().equals(DiscoveryScope.from(network.current()).fingerprint()))
          throw new IllegalStateException("APPROVAL_CHANGED");
        validateScope(scope, e.expectedIp);
      };
      Result result;
      try {
        result = reader.read(p.getValue(), guard);
        // 마지막 응답 도중 승인이 취소된 경우에도 해당 결과를 저장하지 않는다.
        guard.run();
      } catch (Exception ex) {
        if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
        result = new Result(State.STALE, null, null, List.of(), "COLLECTION_ERROR");
      }
      store.saveResult(id, e.approvedAt, result);
      return view(id);
    } finally {
      busy.set(false);
    }
  }

  public View disable(long id) {
    store.disable(id);
    return view(id);
  }

  @Scheduled(fixedDelay = 10000, initialDelay = 10000)
  public void scheduled() {
    if (!scheduling) return;
    for (var e : repository.findAllByEnabledTrue().stream().limit(8).toList()) {
      try {
        collect(e.deviceId);
      } catch (Exception ignored) {
        /* 미승인·변경된 네트워크에는 요청하지 않는다. */
      }
    }
  }

  private ResponseStatusException problem(HttpStatus status, String message) {
    return new ResponseStatusException(status, message);
  }
}
