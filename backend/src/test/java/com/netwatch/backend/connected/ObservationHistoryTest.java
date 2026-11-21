package com.netwatch.backend.connected;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.netwatch.backend.connected.ConnectedModels.*;
import com.netwatch.backend.device.*;
import com.netwatch.backend.diagnostics.DiagnosticModels.Adapter;
import com.netwatch.backend.discovery.*;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import com.netwatch.backend.localnetwork.*;
import com.netwatch.backend.metric.DeviceMetricRepository;
import com.netwatch.backend.monitoring.*;
import com.netwatch.backend.websocket.CommittedMessagePublisher;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.*;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties="spring.datasource.url=jdbc:h2:mem:observation-history-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class ObservationHistoryTest {
  @Autowired ConnectedInventory inventory;
  @Autowired ConnectedController controller;
  @Autowired ConnectedCandidateRepository candidates;
  @Autowired ConnectedObservationRepository evidence;
  @Autowired ConnectedEventRepository events;
  @Autowired DiscoveryStore discovery;
  @Autowired DiscoveryProperties config;
  @Autowired DiscoveryService discoveryService;
  @Autowired DiscoveredDeviceRepository raw;
  @Autowired DiscoveryRepository sessions;
  @Autowired DeviceRepository devices;
  @Autowired DeviceMetricRepository metrics;
  @Autowired com.netwatch.backend.event.MonitoringEventRepository pingEvents;
  @Autowired DeviceMonitoringService monitoring;
  @Autowired CommittedMessagePublisher publisher;
  @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
  @MockitoBean LocalNetworkInventory network;
  @MockitoBean DiscoveryNetworkReader reader;
  @MockitoBean PingCollector ping;
  @Value("${local.server.port}") int port;
  LocalNetworkSnapshot lan(String ip) {
    return new LocalNetworkSnapshot(List.of(new Adapter(12,"Test LAN",true,false,List.of(ip+"/24"),"ETHERNET")),
        12,"Test LAN","ETHERNET",ip,24,"255.255.255.0","192.168.50.1",true,Instant.now(),null,"");
  }
  @BeforeEach void prepare() throws Exception {
    policies.deleteAll(); erasures.deleteAll();
    org.springframework.test.util.ReflectionTestUtils.setField(observer,"scheduling",false);
    evidence.deleteAll(); events.deleteAll(); candidates.deleteAll(); raw.deleteAll(); sessions.deleteAll();
    metrics.deleteAll(); pingEvents.deleteAll(); devices.deleteAll();
    when(network.current()).thenAnswer(invocation -> lan("192.168.50.4"));
    when(reader.interfaceMatches(any())).thenReturn(true);
    when(reader.neighbors(any())).thenReturn(List.of(new DiscoveryNetworkReader.Neighbor("192.168.50.2","02-11-22-33-44-55",12,"STALE")));
    when(reader.routes()).thenReturn(List.of(new DiscoveryNetworkReader.Route(12,Ipv4Subnet.parse("0.0.0.0/0"),"192.168.50.1",25),new DiscoveryNetworkReader.Route(12,Ipv4Subnet.parse("192.168.50.0/24"),"0.0.0.0",25)));
    when(ping.ping(anyString())).thenReturn(new PingResult(true,2L));
    org.springframework.test.util.ReflectionTestUtils.setField(discoveryService,"lastStartedNanos",0L);
  }
  DiscoveryResponse session() {
    return discovery.create(Mode.PASSIVE, DiscoveryScope.from(lan("192.168.50.4")),config);
  }
  Observation cache(String ip,String mac,Instant at) {
    return new Observation(ip,mac,null,DeviceType.UNKNOWN,Method.NEIGHBOR_CACHE,ResponseStatus.CACHE_ONLY,"STALE",null,at,"Test only",null);
  }
  Observation probe(String ip,ResponseStatus status) {
    return new Observation(ip,null,null,DeviceType.UNKNOWN,Method.ICMP,status,null,null,Instant.now(),"Test only",status==ResponseStatus.ERROR ? "TEST_ERROR" : null);
  }
  Row add(String ip,String mac) {
    var s=session(); discovery.append(s.id(),List.of(cache(ip,mac,Instant.now())));
    return inventory.snapshot().devices().stream().filter(r->r.ipAddress().equals(ip)&&Objects.equals(r.macAddress(),mac)).findFirst().orElseThrow();
  }
  @Autowired PassiveObservationService observer;
  @Autowired ObservationPolicyRepository policies;
  @Autowired ConnectedErasureRepository erasures;

  List<Observation> autoRows(Instant at,String state) {
    return List.of(new Observation("192.168.50.2","02-11-22-33-44-55",null,DeviceType.UNKNOWN,
        Method.NEIGHBOR_CACHE,ResponseStatus.CACHE_ONLY,state,null,at,"test",null));
  }
  DiscoveryScope scope(){return DiscoveryScope.from(lan("192.168.50.4"));}
  @Test void repeatedAutomaticCacheIsOneIntervalWithTwoObservations() {
    var at=Instant.now().minusSeconds(240).truncatedTo(java.time.temporal.ChronoUnit.MICROS);
    inventory.ingestPassive(scope(),autoRows(at,"STALE"));
    inventory.ingestPassive(scope(),autoRows(at.plusSeconds(120),"STALE"));
    var r=inventory.snapshot().devices().getFirst();
    assertEquals(2,r.discoveryCount()); assertEquals(1,evidence.count()); assertEquals(1,events.count());
    var detail=inventory.detail(r.id());
    assertEquals(at,detail.device().firstSeenAt()); assertEquals(at.plusSeconds(120),detail.device().lastSeenAt());
    assertEquals(2,detail.history().getFirst().occurrences()); assertNull(detail.history().getFirst().sessionId());
    assertEquals("AUTOMATIC_PASSIVE",detail.history().getFirst().source());
    assertEquals(1,detail.addressHistory().size());
  }
  @Test void changedStateAddsIntervalButMissingDeviceDoesNotDeleteHistory() {
    var at=Instant.now().minusSeconds(240);
    inventory.ingestPassive(scope(),autoRows(at,"STALE"));
    inventory.ingestPassive(scope(),autoRows(at.plusSeconds(120),"REACHABLE"));
    inventory.ingestPassive(scope(),List.of());
    assertEquals(1,candidates.count()); assertEquals(2,evidence.count());
    assertEquals(2,inventory.snapshot().devices().getFirst().discoveryCount());
  }
  @Test void duplicateAutomaticBatchDoesNotCountTwice() {
    var rows=autoRows(Instant.now(),"STALE");
    inventory.ingestPassive(scope(),rows); inventory.ingestPassive(scope(),rows);
    assertEquals(1,inventory.snapshot().devices().getFirst().discoveryCount()); assertEquals(1,evidence.count());
  }
  @Test void rediscoveryKeepsUserNameAndLegacyImportDoesNotDuplicateCounts() {
    var r=add("192.168.50.2","02-11-22-33-44-55");
    inventory.update(r.id(),new ConnectedController.Update(r.version(),"내 전화",DeviceType.COMPUTER,Connection.WIRELESS,"보존 메모",true));
    controller.sync(null); controller.sync(null);
    inventory.ingestPassive(scope(),autoRows(Instant.now(),"STALE"));
    var after=inventory.detail(r.id()).device();
    assertEquals(2,after.discoveryCount()); assertEquals("내 전화",after.userName()); assertEquals("보존 메모",after.notes());
    assertTrue(after.confirmed()); assertEquals(1,events.count());
  }
  @Test void localDhcpHasAddressHistoryWhileRemoteDhcpRemainsUncertain() {
    for(var ip:List.of("192.168.50.4","192.168.50.5")) {
      var target=DiscoveryScope.from(lan(ip));
      inventory.ingestPassive(target,List.of(new Observation(ip,null,null,DeviceType.COMPUTER,Method.LOCAL_INTERFACE,
          ResponseStatus.LOCAL_OBSERVED,null,null,Instant.now(),"local",null)));
    }
    var local=inventory.snapshot().devices().getFirst(); assertEquals(2,inventory.detail(local.id()).addressHistory().size());
    inventory.ingestPassive(scope(),autoRows(Instant.now(),"STALE"));
    var target=autoRows(Instant.now(),"STALE").getFirst();
    inventory.ingestPassive(scope(),List.of(new Observation("192.168.50.3",target.macAddress(),null,DeviceType.UNKNOWN,
        Method.NEIGHBOR_CACHE,ResponseStatus.CACHE_ONLY,"STALE",null,Instant.now(),"dhcp",null)));
    assertEquals(3,candidates.count()); assertEquals(2,events.count());
  }
  @Test void randomizedMacCreatesAnotherCandidateWithoutCopyingName() {
    var first=add("192.168.50.2","02-11-22-33-44-55");
    inventory.update(first.id(),new ConnectedController.Update(first.version(),"iPhone",DeviceType.UNKNOWN,Connection.WIRELESS,"",true));
    inventory.ingestPassive(scope(),List.of(cache(first.ipAddress(),"02-AA-BB-CC-DD-EE",Instant.now())));
    assertEquals(2,candidates.count()); assertEquals(2,events.count());
    assertEquals(1,inventory.snapshot().devices().stream().filter(x->x.userName()==null).count());
  }
  @Test void unapprovedNetworkIsNeverCollectedAndAllowedScheduledCallbackOnlyReadsCache() throws Exception {
    observer.collect(); verifyNoInteractions(reader,ping);
    observer.enable(true,scope().fingerprint());
    org.springframework.test.util.ReflectionTestUtils.setField(observer,"scheduling",true);
    observer.scheduled(); observer.scheduled();
    assertTrue(observer.view().eligible()); assertNotNull(observer.view().lastSuccessAt());
    assertEquals(0,sessions.count()); verify(reader,times(1)).neighbors(any()); verifyNoInteractions(ping);
    assertEquals(2,candidates.count()); assertEquals(2,evidence.count());
    assertEquals(2,inventory.snapshot().devices().stream().mapToLong(Row::discoveryCount).sum());
    org.springframework.test.util.ReflectionTestUtils.setField(observer,"scheduling",false);
  }
  @Test void networkChangesAndWideLanSuspendAutomaticObservation() {
    observer.enable(true,scope().fingerprint()); clearInvocations(reader);
    when(network.current()).thenReturn(lan("192.168.50.5")); observer.collect();
    assertEquals("SUSPENDED",observer.view().status()); verifyNoInteractions(reader,ping);
    var wide=new LocalNetworkSnapshot(List.of(new Adapter(12,"Test LAN",true,false,List.of("192.168.50.4/16"),"ETHERNET")),
        12,"Test LAN","ETHERNET","192.168.50.4",16,"255.255.0.0","192.168.50.1",true,Instant.now(),null,"");
    when(network.current()).thenReturn(wide);
    assertThrows(ResponseStatusException.class,()->observer.enable(true,DiscoveryScope.from(wide).fingerprint()));
    assertThrows(ResponseStatusException.class,()->observer.enable(false,"invalid"));
  }
  @Test void revocationWhileReadingDropsCollectedResult() throws Exception {
    observer.enable(true,scope().fingerprint());
    when(reader.neighbors(any())).thenAnswer(invocation->{observer.disable(); return List.of(new DiscoveryNetworkReader.Neighbor("192.168.50.2","02-11-22-33-44-55",12,"STALE"));});
    observer.collect(); assertEquals(0,candidates.count()); assertFalse(observer.view().enabled());
  }
  @Test void sameRepositoriesAfterServiceRecreationKeepPolicyAndCounts() {
    observer.enable(true,scope().fingerprint()); observer.collect();
    var reloaded=new PassiveObservationService(discoveryService,inventory,catalog,policies,properties,transactions);
    assertTrue(reloaded.view().eligible()); assertNotNull(reloaded.view().lastSuccessAt());
    assertEquals(2,inventory.snapshot().devices().size());
  }
  @Test void deleteOnlyCandidateHistoryAndSuppressOldImports() {
    var r=add("192.168.50.2","02-11-22-33-44-55"); var d=inventory.register(r.id(),true,r.version());
    assertThrows(ResponseStatusException.class,()->inventory.deleteRecord(r.id(),r.version()+1,true));
    inventory.deleteRecord(r.id(),r.version(),true); controller.sync(null);
    assertEquals(0,candidates.count()); assertEquals(0,evidence.count()); assertEquals(0,events.count());
    assertEquals(1,raw.count()); assertTrue(devices.findById(d.id()).isPresent());
    inventory.ingestPassive(scope(),autoRows(Instant.now(),"STALE")); assertEquals(1,candidates.count());
  }
  @Test void resetRequiresExactCurrentConfirmationAndStopsAutoWithoutTouchingDevices() {
    var r=add("192.168.50.2","02-11-22-33-44-55"); var d=inventory.register(r.id(),true,r.version());
    observer.enable(true,scope().fingerprint()); var preview=inventory.deletionPreview();
    assertThrows(ResponseStatusException.class,()->inventory.resetHistory(preview.revision(),true,"잘못된 확인"));
    assertThrows(ResponseStatusException.class,()->inventory.resetHistory(preview.revision()-1,true,"전체 관측 기록 초기화"));
    inventory.resetHistory(preview.revision(),true,"전체 관측 기록 초기화"); controller.sync(null);
    assertEquals(0,candidates.count()); assertEquals(0,evidence.count()); assertEquals(0,events.count());
    assertFalse(observer.view().enabled()); assertTrue(devices.findById(d.id()).isPresent()); assertEquals(1,raw.count());
    add("192.168.50.2","02-11-22-33-44-55"); assertEquals(1,candidates.count());
  }
  @Autowired ConnectedCatalogRepository catalog;
  @Autowired ObservationProperties properties;

  @Test void intervalPersistsAndOldRequestsKeepExistingInterval() {
    assertEquals(120,observer.view().intervalSeconds());
    observer.enable(true,scope().fingerprint(),300);
    var reloaded=new PassiveObservationService(discoveryService,inventory,catalog,policies,properties,transactions);
    assertEquals(300,reloaded.view().intervalSeconds());
    reloaded.disable(); reloaded.enable(true,scope().fingerprint());
    assertEquals(300,reloaded.view().intervalSeconds());
    assertThrows(ResponseStatusException.class,()->observer.enable(true,scope().fingerprint(),29));
    assertThrows(ResponseStatusException.class,()->observer.enable(true,scope().fingerprint(),901));
    assertEquals(300,reloaded.view().intervalSeconds());
  }
  @Test void dueTimeUsesSavedPeriodAndLatestCompletedOrFailedAttempt() {
    var now=Instant.parse("2026-01-01T00:00:00Z"); var p=new ObservationPolicy();
    p.enabled=true; p.intervalSeconds=300; p.lastAttemptAt=now;
    p.lastSuccessAt=now.plusSeconds(3);
    assertFalse(PassiveObservationService.due(p,properties,now.plusSeconds(302)));
    assertTrue(PassiveObservationService.due(p,properties,now.plusSeconds(303)));
    p.lastAttemptAt=now.plusSeconds(400); // 실패해도 빠른 재시도로 OS 조회를 반복하지 않는다.
    assertFalse(PassiveObservationService.due(p,properties,now.plusSeconds(699)));
    assertTrue(PassiveObservationService.due(p,properties,now.plusSeconds(700)));
    p.enabled=false; assertFalse(PassiveObservationService.due(p,properties,now.plusSeconds(900)));
    p.enabled=true; p.intervalSeconds=null; p.lastAttemptAt=null; p.lastSuccessAt=now;
    assertFalse(PassiveObservationService.due(p,properties,now.plusSeconds(119)));
    assertTrue(PassiveObservationService.due(p,properties,now.plusSeconds(120)));
  }
  @Test void scheduledTicksWaitForSavedPeriodAndContinueAfterRestart() throws Exception {
    observer.enable(true,scope().fingerprint(),300);
    org.springframework.test.util.ReflectionTestUtils.setField(observer,"scheduling",true);
    observer.scheduled(); observer.scheduled(); verify(reader,times(1)).neighbors(any());
    var reloaded=new PassiveObservationService(discoveryService,inventory,catalog,policies,properties,transactions);
    org.springframework.test.util.ReflectionTestUtils.setField(reloaded,"scheduling",true);
    reloaded.scheduled(); verify(reader,times(1)).neighbors(any());
    new TransactionTemplate(transactions).executeWithoutResult(status->{var p=policies.findById(1L).orElseThrow();p.lastAttemptAt=Instant.now().minusSeconds(301);p.lastSuccessAt=p.lastAttemptAt;});
    reloaded.scheduled(); verify(reader,times(2)).neighbors(any()); verifyNoInteractions(ping);
    assertEquals(4,inventory.snapshot().devices().stream().mapToLong(Row::discoveryCount).sum());
  }
  @Test void failedAutomaticReadPreservesHistoryAndUsesRetryInterval() throws Exception {
    observer.enable(true,scope().fingerprint(),120); observer.collect();
    var before=inventory.snapshot().devices(); var count=evidence.count();
    when(reader.neighbors(any())).thenThrow(new java.io.IOException("test only"));
    observer.collect();
    assertEquals("ERROR",observer.view().status()); assertEquals(count,evidence.count());
    for(var old:before){var r=inventory.detail(old.id()).device();assertEquals(old.firstSeenAt(),r.firstSeenAt());assertEquals(old.lastSeenAt(),r.lastSeenAt());assertEquals(old.discoveryCount(),r.discoveryCount());}
    assertFalse(PassiveObservationService.due(policies.findById(1L).orElseThrow(),properties,Instant.now()));
    verifyNoInteractions(ping);
  }
  @Test void legacyImportPreservesActualOldObservationTimeWithoutInventingNow() {
    var original=Instant.parse("2025-05-01T08:30:00Z"); var s=session();
    discovery.append(s.id(),List.of(cache("192.168.50.2","02-11-22-33-44-55",original)));
    evidence.deleteAll(); events.deleteAll(); candidates.deleteAll();
    controller.sync(null); controller.sync(null);
    var r=inventory.snapshot().devices().getFirst();
    assertEquals(original,r.firstSeenAt());assertEquals(original,r.lastSeenAt());
    assertEquals(1,r.discoveryCount());assertEquals(1,events.count());
  }
  @Test void policyApiValidatesBoundsAndReadsPersistedSettings() throws Exception {
    var client=java.net.http.HttpClient.newHttpClient();
    var uri=java.net.URI.create("http://127.0.0.1:"+port+"/api/connected-devices/observation-policy");
    for(int seconds:List.of(29,901)) {
      var request=java.net.http.HttpRequest.newBuilder(uri).header("Content-Type","application/json").POST(java.net.http.HttpRequest.BodyPublishers.ofString("{\"approved\":true,\"fingerprint\":\""+scope().fingerprint()+"\",\"intervalSeconds\":"+seconds+"}")).build();
      assertEquals(400,client.send(request,java.net.http.HttpResponse.BodyHandlers.ofString()).statusCode());
    }
    var request=java.net.http.HttpRequest.newBuilder(uri).header("Content-Type","application/json").POST(java.net.http.HttpRequest.BodyPublishers.ofString("{\"approved\":true,\"fingerprint\":\""+scope().fingerprint()+"\",\"intervalSeconds\":300}")).build();
    assertEquals(200,client.send(request,java.net.http.HttpResponse.BodyHandlers.ofString()).statusCode());
    var response=client.send(java.net.http.HttpRequest.newBuilder(uri).GET().build(),java.net.http.HttpResponse.BodyHandlers.ofString());
    assertEquals(200,response.statusCode());assertTrue(response.body().contains("\"intervalSeconds\":300"));
    assertEquals(0,candidates.count()); verifyNoInteractions(reader,ping);
  }

}
