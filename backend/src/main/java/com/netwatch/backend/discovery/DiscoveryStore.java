package com.netwatch.backend.discovery;

import com.netwatch.backend.device.*;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DiscoveryStore {
  private final DiscoveryRepository sessions;
  private final DiscoveredDeviceRepository candidates;
  private final DeviceRepository devices;
  private final com.netwatch.backend.connected.ConnectedInventory connected;
  private final com.netwatch.backend.websocket.CommittedMessagePublisher publisher;

  public DiscoveryStore(
      DiscoveryRepository sessions,
      DiscoveredDeviceRepository candidates,
      DeviceRepository devices,
      com.netwatch.backend.connected.ConnectedInventory connected,
      com.netwatch.backend.websocket.CommittedMessagePublisher publisher) {
    this.sessions = sessions;
    this.candidates = candidates;
    this.devices = devices;
    this.connected = connected;
    this.publisher = publisher;
  }

  @Transactional
  public DiscoveryResponse create(Mode mode, DiscoveryScope scope, DiscoveryProperties config) {
    return DiscoveryResponse.from(
        sessions.saveAndFlush(new DiscoverySession(mode, scope, config)), List.of());
  }

  @Transactional(readOnly = true)
  public DiscoveryResponse get(long id) {
    var session =
        sessions
            .findById(id)
            .orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "탐색 이력을 찾을 수 없습니다."));
    var found = candidates.findBySession_IdOrderByIdAsc(id);
    var existing =
        found.isEmpty()
            ? Map.<String, Device>of()
            : devices
                .findAllByIpAddressIn(found.stream().map(d -> d.ipAddress).distinct().toList())
                .stream()
                .collect(Collectors.toMap(Device::getIpAddress, Function.identity()));
    // 같은 IP에 관제 대상이 있다는 사실만 표시한다. MAC/IP로 장비 동일성을 확정하거나 후보를 병합하지 않는다.
    var rows =
        found.stream()
            .map(
                d -> {
                  Device monitored = existing.get(d.ipAddress);
                  boolean active = monitored != null && !monitored.isDeleted();
                  return d.response(active ? monitored.getId() : null,
                      monitored == null ? "NONE" : active ? "EXISTING_IP" : "ARCHIVED_IP");
                })
            .toList();
    return DiscoveryResponse.from(session, rows);
  }

  @Transactional(readOnly = true)
  public List<DiscoveryResponse> history(Long before) {
    if (before != null && before < 1)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이력 커서는 양수여야 합니다.");
    return (before == null
            ? sessions.findTop30ByOrderByIdDesc()
            : sessions.findTop30ByIdLessThanOrderByIdDesc(before))
        .stream().map(s -> DiscoveryResponse.from(s, List.of())).toList();
  }

  @Transactional
  public void append(long id, List<Observation> observations) {
    var s = entity(id);
    if (!s.running()) return;
    if (s.resultCount + observations.size() > 600)
      throw new IllegalStateException("탐색 결과 개수 제한 초과");
    var saved = candidates.saveAllAndFlush(observations.stream().map(o -> new DiscoveredDevice(s, o)).toList());
    // Discovery와 같은 트랜잭션에서 원본 관측을 공유한다. 새 탐색 엔진은 만들지 않는다.
    connected.ingest(DiscoveryResponse.from(s, saved.stream().map(o -> o.response(null, "NONE")).toList()));
    s.resultCount += observations.size();
    int attempts = (int) observations.stream().filter(o -> o.method() == Method.ICMP).count();
    if (s.mode == Mode.PASSIVE) {
      s.processedCount += observations.size();
      s.totalCount = s.processedCount;
    } else s.processedCount += attempts;
  }

  @Transactional
  public void message(long id, String message) {
    var s = entity(id);
    if (s.running()) s.message = message;
  }

  @Transactional
  public void cancelling(long id) {
    var s = entity(id);
    if (s.running()) {
      s.state = State.CANCELLING;
      s.message = "진행 중인 검사를 정리하고 있습니다.";
    }
  }

  @Transactional
  public void finish(long id, State state, String message) {
    var s = entity(id);
    if (s.running()) {
      s.state = state;
      s.message = message;
      s.completedAt = Instant.now();
      publisher.send("/topic/connected-devices", new com.netwatch.backend.connected.ConnectedModels.Change(
          "CONNECTED_DEVICES_CHANGED", "DISCOVERY_FINISHED", null, 0, Instant.now()));
    }
  }

  @Transactional
  public void expire() {
    sessions
        .findByStateInAndDeadlineAtBefore(
            List.of(State.RUNNING, State.CANCELLING), Instant.now().minusSeconds(5))
        .forEach(
            s -> {
              s.state = State.INTERRUPTED;
              s.completedAt = Instant.now();
              s.message = "서버 중단 또는 전체 시간 제한 이후 남은 작업입니다. 저장된 관측만 보존합니다.";
            });
  }

  private DiscoverySession entity(long id) {
    return sessions
        .findLockedById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "탐색 이력을 찾을 수 없습니다."));
  }
}
