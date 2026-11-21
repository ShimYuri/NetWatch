package com.netwatch.backend.connected;

import static com.netwatch.backend.connected.ConnectedModels.*;
import com.netwatch.backend.device.*;
import com.netwatch.backend.device.dto.*;
import com.netwatch.backend.discovery.*;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import com.netwatch.backend.localnetwork.LocalNetworkInventory;
import com.netwatch.backend.metric.*;
import com.netwatch.backend.websocket.CommittedMessagePublisher;
import jakarta.annotation.PostConstruct;
import java.time.*;
import java.util.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ConnectedInventory {
  private final ConnectedCandidateRepository candidates;
  private final ConnectedObservationRepository observations;
  private final ConnectedEventRepository events;
  private final ConnectedCatalogRepository catalog;
  private final DeviceRepository devices;
  private final DeviceService deviceService;
  private final DeviceMetricRepository metrics;
  private final LocalNetworkInventory network;
  private final DiscoveryRepository sessions;
  private final CommittedMessagePublisher publisher;
  private final ObservationPolicyRepository policies;
  private final ObservationProperties properties;
  private final ConnectedErasureRepository erasures;
  private final DiscoveredDeviceRepository sourceRows;

  public ConnectedInventory(ConnectedCandidateRepository candidates, ConnectedObservationRepository observations,
      ConnectedEventRepository events, ConnectedCatalogRepository catalog, DeviceRepository devices,
      DeviceService deviceService, DeviceMetricRepository metrics, LocalNetworkInventory network,
      DiscoveryRepository sessions, CommittedMessagePublisher publisher, ObservationPolicyRepository policies, ObservationProperties properties, ConnectedErasureRepository erasures, DiscoveredDeviceRepository sourceRows) {
    this.candidates=candidates; this.observations=observations; this.events=events; this.catalog=catalog;
    this.devices=devices; this.deviceService=deviceService; this.metrics=metrics; this.network=network;
    this.sessions=sessions; this.publisher=publisher;
    this.policies=policies; this.properties=properties; this.erasures=erasures; this.sourceRows=sourceRows;
  }

  @PostConstruct void initialize() {
    // 한 로컬 서버 안의 실시간 저장·과거 이력 가져오기·사용자 수정을 동일한 DB 잠금으로 직렬화한다.
    if (!catalog.existsById(1L)) catalog.saveAndFlush(new ConnectedCatalog());
  }

  public static String networkKey(DiscoveryResponse s) {
    return ConnectedIdentity.network(s.interfaceName(), s.passiveCidr(), s.gateway());
  }
  private String networkKey(DiscoveryScope s) {
    return ConnectedIdentity.network(s.network().interfaceName(), s.passiveCidr(), s.network().gateway());
  }
  private void changed(String reason, Long id, ConnectedCatalog c) {
    c.revision++;
    publisher.send("/topic/connected-devices", new Change("CONNECTED_DEVICES_CHANGED", reason, id, c.revision, Instant.now()));
  }

  @Transactional
  public void ingest(DiscoveryResponse session) {
    var lock=catalog.lockCatalog().orElseThrow();
    boolean any=false;
    for(var o:session.candidates()) {
      if(o.id()<=Objects.requireNonNullElse(lock.ignoredDiscoveryThrough,0L) || observations.existsBySourceObservationId(o.id())) continue;
      var sample=new Observation(o.ipAddress(),o.macAddress(),o.name(),o.type(),o.method(),o.responseStatus(),o.neighborState(),o.latencyMs(),o.lastObservedAt(),o.message(),o.errorCode());
      any=record(networkKey(session),session.passiveCidr(),o.id(),session.id(),"DISCOVERY",sample) || any;
    }
    if(any) changed("DISCOVERY",null,lock);
  }

  @Transactional
  public void ingestPassive(DiscoveryScope scope,List<Observation> rows) {
    var lock=catalog.lockCatalog().orElseThrow();
    boolean any=false;
    for(var row:rows) any=record(networkKey(scope),scope.passiveCidr(),null,null,"AUTOMATIC_PASSIVE",row) || any;
    if(any) changed("AUTOMATIC_OBSERVATION",null,lock);
  }

  private boolean record(String key,String cidr,Long sourceId,Long sessionId,String origin,Observation o) {
    if(o.method()==Method.GATEWAY) return false;
    // DB의 마이크로초 해상도로 정규화하여 같은 배치 재전송이 나노초 차이로 다시 집계되지 않게 한다.
    var time=o.observedAt().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
    String marker=ConnectedIdentity.candidate(key,o.ipAddress(),o.macAddress(),o.method()==Method.LOCAL_INTERFACE);
    if(sourceId!=null && (erasures.findById(marker).filter(e->sourceId<=e.sourceThrough).isPresent()
        || erasures.existsById(ConnectedIdentity.digest("SOURCE:"+sourceId)))) return false;
      boolean local=o.method()==Method.LOCAL_INTERFACE;
      boolean evidence=local || o.method()==Method.NEIGHBOR_CACHE || o.responseStatus()==ResponseStatus.RESPONDED;
      String identity=ConnectedIdentity.candidate(key, o.ipAddress(), o.macAddress(), local);
      var found=candidates.findByIdentityKey(identity).orElse(null);
      // IP만 있는 Ping은 MAC 기반 후보를 영구 병합하지 않는다. 같은 IP의 기존 후보가 하나일 때만
      // 해당 주소의 응답 이력으로 기록한다. 후보의 MAC이나 최초 식별 정보는 바꾸지 않는다.
      if (found==null && o.macAddress()==null && !local) {
        var sameIp=candidates.findByNetworkKeyAndIpAddress(key, o.ipAddress());
        if (sameIp.size()==1) found=sameIp.getFirst();
      }
      if (found==null && !evidence) return false; // /24 전체의 미응답 주소를 장비로 생성하지 않는다.
      boolean created=found==null;
      var c=created ? new ConnectedCandidate() : found;
      if (created) {
        c.identityKey=identity; c.networkKey=key; c.networkCidr=cidr;
        c.ipAddress=o.ipAddress(); c.macAddress=o.macAddress(); c.local=local;
        c.firstSeenAt=time; c.lastSeenAt=time;
        c.lastMethod=o.method(); c.observedName=local ? "NetWatch 실행 PC" : null;
        candidates.saveAndFlush(c);
        if (!local) events.save(new ConnectedCandidateEvent(c));
      }
      var previous="AUTOMATIC_PASSIVE".equals(origin) ? observations.findTopByCandidate_IdAndSourceOrderByObservedAtDescIdDesc(c.id,origin).orElse(null) : null;
      if(previous!=null && !time.isAfter(previous.lastObservedAt==null ? previous.observedAt : previous.lastObservedAt)) return false;
      if (evidence) {
        if (time.isBefore(c.firstSeenAt)) c.firstSeenAt=time;
        if (!time.isBefore(c.lastSeenAt)) {
          c.lastSeenAt=time; c.lastMethod=o.method(); c.neighborState=o.neighborState();
          if (local) c.ipAddress=o.ipAddress();
        }
      }
      if (o.method()==Method.ICMP && (c.lastCheckedAt==null || !time.isBefore(c.lastCheckedAt))) {
        c.lastCheckedAt=time; c.pingStatus=o.responseStatus();
      }
      if (o.responseStatus()==ResponseStatus.RESPONDED && (c.lastRespondedAt==null || time.isAfter(c.lastRespondedAt)))
        c.lastRespondedAt=time;

      // 불변 캐시 상태는 새 행을 쌓지 않고 관측 구간과 횟수만 갱신한다.
      if(previous!=null && Objects.equals(previous.ipAddress,o.ipAddress()) && Objects.equals(previous.macAddress,o.macAddress())
          && previous.method==o.method() && previous.responseStatus==o.responseStatus()
          && Objects.equals(previous.neighborState,o.neighborState()) && Objects.equals(previous.errorCode,o.errorCode())) {
        previous.lastObservedAt=time;
        previous.occurrences=Objects.requireNonNullElse(previous.occurrences,1L)+1;
      } else {
        var h=new ConnectedObservation();
        h.sourceObservationId=sourceId; h.sessionId=sessionId; h.candidate=c; h.source=origin;
        h.ipAddress=o.ipAddress(); h.macAddress=o.macAddress(); h.method=o.method(); h.responseStatus=o.responseStatus();
        h.neighborState=o.neighborState(); h.observedAt=time; h.lastObservedAt=time; h.latencyMs=o.latencyMs(); h.errorCode=o.errorCode();
        observations.save(h);
      }
      return true;
  }

  @Transactional public void notifyPolicy(){ changed("OBSERVATION_POLICY",null,catalog.lockCatalog().orElseThrow()); }

  private void attachCounts(List<ConnectedCandidate> rows) {
    var totals=new HashMap<Long,Long>();
    observations.totals(List.of(Method.LOCAL_INTERFACE,Method.NEIGHBOR_CACHE),ResponseStatus.RESPONDED).forEach(t->totals.put(t.getCandidateId(),t.getTimes()));
    rows.forEach(c->c.discoveryCount=totals.getOrDefault(c.id,0L));
  }

  @Transactional(readOnly=true)
  public Snapshot snapshot() {
    var scope=DiscoveryScope.from(network.current());
    String key=networkKey(scope);
    var stored=candidates.findTop1000ByOrderByLastSeenAtDescIdDesc();
    attachCounts(stored);
    var active=devices.findAllByDeletedFalseOrderByIdAsc();
    var latest=metrics.findLatestForActiveDevices();
    var last=sessions.findTopByGatewayAndPassiveCidrAndInterfaceNameOrderByIdDesc(
        scope.network().gateway(), scope.passiveCidr(), scope.network().interfaceName()).orElse(null);
    var lastScan=last==null ? null : DiscoveryResponse.from(last, List.of());
    var now=Instant.now();
    List<Row> rows=stored.stream().map(c -> row(c, scope, key, now, active, latest, lastScan)).toList();
    var current=rows.stream().filter(Row::currentNetwork).toList();
    var summary=new Summary(current.size(), (int)current.stream().filter(r->r.status()==Status.RESPONDING).count(),
        (int)current.stream().filter(r->r.status()==Status.OBSERVED).count(),
        (int)current.stream().filter(r->r.identityUncertain() && !r.confirmed() && r.firstSeenAt().isAfter(now.minusSeconds(86400))).count(),
        (int)current.stream().map(Row::monitoredDeviceId).filter(Objects::nonNull).distinct().count());
    return new Snapshot(catalog.findById(1L).orElseThrow().revision, now, key, scope.passiveCidr(),
        scope.passiveAllowed(), candidates.count(), candidates.count()>stored.size(),
        lastScan==null ? null : lastScan.startedAt(), lastScan==null ? null : lastScan.state().name(), summary, rows,
        events.recent(key, PageRequest.of(0,50)).stream().map(ConnectedCandidateEvent::response).toList(),
        ObservationPolicyView.from(policies.findById(1L).orElse(null),scope,properties));
  }

  private Row row(ConnectedCandidate c, DiscoveryScope scope, String key, Instant now,
      List<Device> active, List<DeviceMetric> latest, DiscoveryResponse lastScan) {
    boolean same=c.networkKey.equals(key);
    var d=same ? active.stream().filter(x->x.getIpAddress().equals(c.ipAddress) && x.getCollectionMode()!=CollectionMode.SIMULATION).findFirst().orElse(null) : null;
    // 관제 매핑은 같은 IP의 관제 대상이라는 의미다. MAC의 소유 기기를 인증한 링크가 아니다.
    var m=d==null ? null : latest.stream().filter(x->x.getDevice().getId().equals(d.getId())
        && x.getDataSource()==CollectionMode.PING
        && !x.getCollectedAt().isBefore(d.getMonitoringStartedAt())).findFirst().orElse(null);
    Instant checked=c.lastCheckedAt, responded=c.lastRespondedAt;
    String ping=c.pingStatus==null ? "UNTESTED" : c.pingStatus.name(), source="DISCOVERY";
    if (m!=null) {
      var at=m.getCollectedAt().atZone(ZoneId.systemDefault()).toInstant();
      if (checked==null || at.isAfter(checked)) {
        checked=at; ping=m.getCollectionError()!=null ? "ERROR" : m.isReachable() ? "RESPONDED" : "NO_RESPONSE"; source="PING_MONITORING";
        if (m.isReachable()) responded=at;
        else if (d.getLastRespondedAt()!=null) {
          var previous=d.getLastRespondedAt().atZone(ZoneId.systemDefault()).toInstant();
          if (responded==null || previous.isAfter(responded)) responded=previous;
        }
      }
    }
    Instant seen=c.lastSeenAt;
    if (responded!=null && responded.isAfter(seen)) seen=responded;
    boolean failed=lastScan!=null && Set.of(State.FAILED,State.INTERRUPTED,State.NETWORK_CHANGED).contains(lastScan.state())
        && !lastScan.startedAt().isBefore(seen);
    var status=ConnectedStatus.evaluate(same,scope.passiveAllowed(),c.local && c.ipAddress.equals(scope.network().ipv4()),seen,responded,ping,now,failed);
    return new Row(c.id,c.version,c.networkKey,c.networkCidr,c.ipAddress,c.macAddress,null,c.userName,c.observedName,
        c.userType!=DeviceType.UNKNOWN ? c.userType : c.local ? DeviceType.COMPUTER : DeviceType.UNKNOWN,
        c.userType!=DeviceType.UNKNOWN ? "USER" : c.local ? "LOCAL_INTERFACE" : "UNKNOWN",
        c.connectionType,c.connectionType==Connection.UNKNOWN ? "UNKNOWN" : "USER",c.notes,c.confirmed,
        c.firstSeenAt,seen,responded,checked,source,ping,c.lastMethod,c.neighborState,status,same,
        d==null ? null : d.getId(),d==null ? "NONE" : "SAME_IP",!c.local,c.discoveryCount);
  }

  @Transactional(readOnly=true)
  public Detail detail(long id) {
    var c=candidates.findById(id).orElseThrow(ConnectedInventory::notFound);
    attachCounts(List.of(c));
    // 상세도 목록과 동일한 상태 계산을 사용한다.
    var view=snapshot().devices().stream().filter(r->r.id()==id).findFirst().orElseGet(() -> {
      var scope=DiscoveryScope.from(network.current());
      return row(c,scope,networkKey(scope),Instant.now(),devices.findAllByDeletedFalseOrderByIdAsc(),metrics.findLatestForActiveDevices(),null);
    });
    var related=candidates.findTop1000ByOrderByLastSeenAtDescIdDesc().stream()
        .filter(x->!x.id.equals(c.id) && x.networkKey.equals(c.networkKey)
            && (x.ipAddress.equals(c.ipAddress) || c.macAddress!=null && c.macAddress.equals(x.macAddress)))
        .limit(20).map(x->x.id).toList();
    return new Detail(view,observations.findTop100ByCandidate_IdOrderByObservedAtDescIdDesc(id).stream().map(ConnectedObservation::response).toList(),related,observations.addresses(id).stream().map(a->new Address(a.getIpAddress(),a.getMacAddress(),a.getFirstSeenAt(),a.getLastSeenAt(),a.getObservations())).toList());
  }

  @Transactional
  public Detail update(long id, ConnectedController.Update r) {
    var lock=catalog.lockCatalog().orElseThrow();
    var c=candidates.locked(id).orElseThrow(ConnectedInventory::notFound);
    if (c.version!=r.version()) throw new ResponseStatusException(HttpStatus.CONFLICT,"다른 화면에서 수정됐습니다. 다시 조회하세요.");
    c.userName=r.userName()==null || r.userName().isBlank() ? null : r.userName().trim();
    c.userType=r.deviceType(); c.connectionType=r.connectionType(); c.notes=r.notes()==null ? "" : r.notes().trim(); c.confirmed=r.confirmed();
    candidates.flush(); changed("UPDATED",id,lock);
    return detail(id);
  }

  @Transactional
  public DeviceResponse register(long id, boolean approved, long version) {
    var lock=catalog.lockCatalog().orElseThrow();
    var c=candidates.locked(id).orElseThrow(ConnectedInventory::notFound);
    var scope=DiscoveryScope.from(network.current());
    if (!approved || c.version!=version || !scope.passiveAllowed() || !c.networkKey.equals(networkKey(scope)))
      throw new ResponseStatusException(HttpStatus.CONFLICT,"현재 개인 LAN과 후보를 확인하고 Ping 관제 등록을 승인하세요.");
    var existing=devices.findByIpAddress(c.ipAddress).orElse(null);
    if (existing!=null) {
      if (existing.isDeleted()) throw new ResponseStatusException(HttpStatus.CONFLICT,"같은 IP의 보관된 관제 장비가 있습니다. 자동 복원하지 않습니다.");
      return DeviceResponse.from(existing);
    }
    if (c.local) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"실행 PC는 기존 로컬 네트워크 등록 기능을 사용하세요.");
    var result=deviceService.create(new DeviceRequest(c.userName==null ? "발견 장비 " + c.ipAddress : c.userName,
        c.userType,c.ipAddress,null,false,CollectionMode.PING,SimulationScenario.NORMAL));
    changed("REGISTERED",id,lock);
    return result;
  }

  @Transactional(readOnly=true)
  public DeletionPreview deletionPreview(){return new DeletionPreview(catalog.findById(1L).orElseThrow().revision,candidates.count(),observations.count(),events.count());}

  @Transactional
  public void deleteRecord(long id,long version,boolean approved) {
    var lock=catalog.lockCatalog().orElseThrow();
    var c=candidates.locked(id).orElseThrow(ConnectedInventory::notFound);
    if(!approved || c.version!=version) throw new ResponseStatusException(HttpStatus.CONFLICT,"삭제할 최신 기록을 다시 확인하세요.");
    erasures.save(new ConnectedErasure(c.identityKey,sourceRows.highestId()));
    for(var sourceId:observations.sourceIds(id))
      erasures.save(new ConnectedErasure(ConnectedIdentity.digest("SOURCE:"+sourceId),sourceId));
    policies.findById(1L).ifPresent(p->p.grantId=UUID.randomUUID().toString());
    observations.erase(id); events.erase(id); candidates.delete(c); candidates.flush();
    changed("DELETED",id,lock);
  }

  @Transactional
  public void resetHistory(long revision,boolean approved,String confirmation) {
    var lock=catalog.lockCatalog().orElseThrow();
    if(!approved || lock.revision!=revision || !"전체 관측 기록 초기화".equals(confirmation))
      throw new ResponseStatusException(HttpStatus.CONFLICT,"최신 삭제 범위와 확인 문구를 다시 확인하세요.");
    // 관제 Device·Ping·트래픽·Discovery 원본은 보존한다. 자동 관측의 진행 결과도 재사용하지 않는다.
    policies.findById(1L).ifPresent(p->{p.enabled=false; p.grantId=UUID.randomUUID().toString();});
    lock.ignoredDiscoveryThrough=sourceRows.highestId();
    observations.deleteAllInBatch(); events.deleteAllInBatch(); candidates.deleteAllInBatch(); erasures.deleteAllInBatch();
    changed("RESET",null,lock);
  }

  private static ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND,"발견 장비 후보를 찾을 수 없습니다."); }
}
