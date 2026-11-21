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
    properties="spring.datasource.url=jdbc:h2:mem:connected-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class ConnectedIntegrationTest {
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
    evidence.deleteAll(); events.deleteAll(); candidates.deleteAll(); raw.deleteAll(); sessions.deleteAll();
    metrics.deleteAll(); pingEvents.deleteAll(); devices.deleteAll();
    when(network.current()).thenReturn(lan("192.168.50.4"));
    when(reader.interfaceMatches(any())).thenReturn(true);
    when(reader.neighbors(any())).thenReturn(List.of(new DiscoveryNetworkReader.Neighbor("192.168.50.2","02-11-22-33-44-55",12,"STALE")));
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
  @Test void exactObservationsAndImportsAreIdempotentWithoutAutomaticRegistration() {
    var row=add("192.168.50.2","02-11-22-33-44-55");
    controller.sync(null); controller.sync(null);
    assertEquals(1,candidates.count()); assertEquals(1,events.count()); assertEquals(1,evidence.count());
    assertEquals(0,devices.count()); assertEquals(Status.OBSERVED,row.status()); assertNull(row.hostname());
    var s=session(); discovery.append(s.id(),List.of(cache(row.ipAddress(),row.macAddress(),Instant.now())));
    assertEquals(1,candidates.count()); assertEquals(1,events.count()); assertEquals(2,inventory.detail(row.id()).history().size());
  }
  @Test void dhcpAndPrivateMacCreateUncertainCandidatesWithoutCopyingUserIdentity() {
    var first=add("192.168.50.2","02-11-22-33-44-55");
    inventory.update(first.id(),new ConnectedController.Update(first.version(),"내 전화",DeviceType.COMPUTER,Connection.WIRELESS,"사용자 메모",true));
    var dhcp=add("192.168.50.3",first.macAddress());
    var privateMac=add(first.ipAddress(),"02-66-77-88-99-AA");
    assertEquals(3,candidates.count()); assertEquals(3,events.count());
    assertNull(dhcp.userName()); assertFalse(privateMac.confirmed()); assertEquals(Connection.UNKNOWN,privateMac.connectionType());
    assertTrue(inventory.detail(first.id()).possibleRelatedIds().containsAll(List.of(dhcp.id(),privateMac.id())));
  }
  @Test void unansweredAddressesDoNotBecomeDevicesOrDisconnectionEvents() {
    var s=session(); discovery.append(s.id(),List.of(probe("192.168.50.99",ResponseStatus.NO_RESPONSE),probe("192.168.50.98",ResponseStatus.ERROR)));
    assertEquals(0,candidates.count()); assertEquals(0,events.count());
    var row=add("192.168.50.2","02-11-22-33-44-55");
    discovery.append(s.id(),List.of(probe(row.ipAddress(),ResponseStatus.NO_RESPONSE)));
    var after=inventory.detail(row.id()).device();
    assertEquals(Status.OBSERVED,after.status()); assertEquals(row.lastSeenAt(),after.lastSeenAt());
    assertEquals("NO_RESPONSE",after.pingStatus()); assertEquals(1,events.count());
  }
  @Test void userMetadataPersistsAndConcurrentEditsAreRejected() {
    var row=add("192.168.50.2","02-11-22-33-44-55");
    var request=new ConnectedController.Update(row.version()," 내 장비 ",DeviceType.SERVER,Connection.WIRED," 메모 ",true);
    var after=inventory.update(row.id(),request).device();
    assertEquals("내 장비",after.userName()); assertEquals("USER",after.typeSource());
    assertEquals("USER",after.connectionSource()); assertEquals("메모",after.notes());
    assertThrows(ResponseStatusException.class,()->inventory.update(row.id(),request));
    controller.sync(null);
    assertEquals("내 장비",inventory.detail(row.id()).device().userName());
    assertEquals(0,inventory.snapshot().summary().newCandidates());
  }
  @Test void registrationUsesExistingDeviceServiceAndNeverCreatesDuplicateIp() {
    var row=add("192.168.50.2","02-11-22-33-44-55");
    assertThrows(ResponseStatusException.class,()->inventory.register(row.id(),false,row.version()));
    var first=inventory.register(row.id(),true,row.version());
    var second=inventory.register(row.id(),true,row.version());
    assertEquals(first.id(),second.id()); assertEquals(1,devices.count());
    assertEquals(CollectionMode.PING,first.collectionMode()); assertFalse(first.snmpEnabled());
    assertEquals(first.id(),inventory.detail(row.id()).device().monitoredDeviceId());
  }
  @Test void changedNetworkCannotRegisterOldCandidates() {
    var row=add("192.168.50.2","02-11-22-33-44-55");
    when(network.current()).thenReturn(new LocalNetworkSnapshot(List.of(),null,null,"UNKNOWN",null,null,null,null,false,Instant.now(),"TEST_ERROR",""));
    assertEquals(Status.UNKNOWN,inventory.detail(row.id()).device().status());
    assertThrows(ResponseStatusException.class,()->inventory.register(row.id(),true,row.version()));
  }
  @Test void executionPcDhcpDoesNotCreateASecondLocalCandidate() {
    var first=session();
    discovery.append(first.id(),List.of(new Observation("192.168.50.4",null,null,DeviceType.COMPUTER,Method.LOCAL_INTERFACE,ResponseStatus.LOCAL_OBSERVED,null,null,Instant.now(),"local",null)));
    when(network.current()).thenReturn(lan("192.168.50.5"));
    var second=discovery.create(Mode.PASSIVE,DiscoveryScope.from(lan("192.168.50.5")),config);
    discovery.append(second.id(),List.of(new Observation("192.168.50.5",null,null,DeviceType.COMPUTER,Method.LOCAL_INTERFACE,ResponseStatus.LOCAL_OBSERVED,null,null,Instant.now(),"local",null)));
    assertEquals(1,candidates.count()); assertEquals(0,events.count());
    assertEquals(Status.LOCAL,inventory.snapshot().devices().getFirst().status());
    assertEquals("192.168.50.5",inventory.snapshot().devices().getFirst().ipAddress());
  }
  @Test void monitoringPingIsReusedWithoutAdditionalProbeAndFailureIsNotDisconnect() {
    var row=add("192.168.50.2","02-11-22-33-44-55");
    var d=inventory.register(row.id(),true,row.version());
    monitoring.monitorDevice(d.id());
    var responding=inventory.detail(row.id()).device();
    assertEquals(Status.RESPONDING,responding.status()); assertEquals("PING_MONITORING",responding.responseSource());
    assertNotNull(responding.lastRespondedAt());
    clearInvocations(ping);
    inventory.snapshot(); verifyNoInteractions(ping);
    when(ping.ping(anyString())).thenReturn(new PingResult(false,null)); monitoring.monitorDevice(d.id());
    assertEquals(Status.OBSERVED,inventory.detail(row.id()).device().status());
    when(ping.ping(anyString())).thenReturn(PingResult.error("TEST_ERROR")); monitoring.monitorDevice(d.id());
    assertEquals(Status.UNKNOWN,inventory.detail(row.id()).device().status());
  }
  @Test void oldLocalObservationNeverCountsAsANewRemoteCandidate() {
    var s=session();
    discovery.append(s.id(),List.of(new Observation("192.168.50.4",null,null,DeviceType.COMPUTER,
        Method.LOCAL_INTERFACE,ResponseStatus.LOCAL_OBSERVED,null,null,Instant.now().minusSeconds(1000),"local",null)));
    assertEquals(Status.STALE,inventory.snapshot().devices().getFirst().status());
    assertEquals(0,inventory.snapshot().summary().newCandidates()); assertEquals(0,events.count());
  }
  @Test void passiveEngineSharesNeighborResultsAndDoesNotPing() throws Exception {
    var created=discoveryService.start(Mode.PASSIVE,discoveryService.scope().fingerprint(),null,false);
    for(int i=0;i<300 && discovery.get(created.id()).state()==State.RUNNING;i++) Thread.sleep(20);
    assertEquals(State.COMPLETED,discovery.get(created.id()).state());
    assertEquals(2,inventory.snapshot().summary().discovered()); // 로컬 PC와 유효한 캐시 후보, 경로 주소는 제외
    verifyNoInteractions(ping); verify(reader).neighbors(any());
  }
  @Test void staleAndCollectionFailureHaveDistinctNonDisconnectStates() {
    var now=Instant.now();
    assertEquals(Status.STALE,ConnectedStatus.evaluate(true,true,false,now.minusSeconds(901),null,"UNTESTED",now,false));
    assertEquals(Status.UNKNOWN,ConnectedStatus.evaluate(true,true,false,now,null,"UNTESTED",now,true));
    assertEquals(Status.RESPONDING,ConnectedStatus.evaluate(true,true,false,now,now,"RESPONDED",now,false));
    assertEquals(Status.OBSERVED,ConnectedStatus.evaluate(true,true,false,now,now,"NO_RESPONSE",now,false));
  }
  @Test void rollbackDoesNotPersistCandidateOrEvent() {
    var s=session();
    assertThrows(IllegalStateException.class,()->new TransactionTemplate(transactions).execute(status->{
      discovery.append(s.id(),List.of(cache("192.168.50.2","02-11-22-33-44-55",Instant.now())));
      throw new IllegalStateException("test rollback");
    }));
    assertEquals(0,candidates.count()); assertEquals(0,events.count()); assertEquals(0,evidence.count());
  }
  @Test void concurrentSessionIngestionCreatesOneCandidateAndOneAlert() throws Exception {
    var first=session(); var second=session();
    var observation=List.of(cache("192.168.50.2","02-11-22-33-44-55",Instant.now()));
    CompletableFuture.allOf(CompletableFuture.runAsync(()->discovery.append(first.id(),observation)),
        CompletableFuture.runAsync(()->discovery.append(second.id(),observation))).get(10,TimeUnit.SECONDS);
    assertEquals(1,candidates.count()); assertEquals(1,events.count()); assertEquals(2,evidence.count());
  }
  @Test void failedDiscoveryDoesNotTurnOldEvidenceIntoDisconnection() {
    var row=add("192.168.50.2","02-11-22-33-44-55");
    var failed=session(); discovery.finish(failed.id(),State.FAILED,"Test failed collection");
    assertEquals(Status.UNKNOWN,inventory.detail(row.id()).device().status());
    assertEquals(1,events.count());
  }
  @Test void httpValidationRejectsInvalidMetadataAndUnapprovedRegistration() throws Exception {
    var row=add("192.168.50.2","02-11-22-33-44-55");
    var client=java.net.http.HttpClient.newHttpClient();
    var request=java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://127.0.0.1:"+port+"/api/connected-devices/"+row.id()+"/register"))
        .header("Content-Type","application/json").POST(java.net.http.HttpRequest.BodyPublishers.ofString("{\"approved\":false,\"version\":0}")).build();
    assertEquals(400,client.send(request,java.net.http.HttpResponse.BodyHandlers.ofString()).statusCode());
    var bad=java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://127.0.0.1:"+port+"/api/connected-devices/"+row.id()))
        .header("Content-Type","application/json").PUT(java.net.http.HttpRequest.BodyPublishers.ofString("{\"version\":-1,\"deviceType\":\"SERVER\",\"connectionType\":\"UNKNOWN\"}")).build();
    assertEquals(400,client.send(bad,java.net.http.HttpResponse.BodyHandlers.ofString()).statusCode());
    assertEquals(0,devices.count());
  }
  @Test void actualWebSocketReceivesConnectedChangesAfterCommit() throws Exception {
    var frames=new LinkedBlockingQueue<String>();
    var socket=java.net.http.HttpClient.newHttpClient().newWebSocketBuilder().header("Origin","http://localhost:5173")
        .buildAsync(java.net.URI.create("ws://localhost:"+port+"/ws"),new java.net.http.WebSocket.Listener(){
          final StringBuilder text=new StringBuilder();
          public void onOpen(java.net.http.WebSocket ws){ws.request(1);}
          public java.util.concurrent.CompletionStage<?> onText(java.net.http.WebSocket ws,CharSequence data,boolean last){
            text.append(data); if(last){frames.add(text.toString());text.setLength(0);} ws.request(1);return null;
          }
        }).get(5,TimeUnit.SECONDS);
    try {
      socket.sendText("CONNECT\naccept-version:1.2\nheart-beat:0,0\n\n\0",true).join();
      assertTrue(frames.poll(5,TimeUnit.SECONDS).startsWith("CONNECTED"));
      socket.sendText("SUBSCRIBE\nid:connected-test\ndestination:/topic/connected-devices\n\n\0",true).join();
      String ready=null;
      for(int attempt=0;attempt<20 && ready==null;attempt++) {
        publisher.send("/topic/connected-devices",new Change("CONNECTED_DEVICES_CHANGED","PING",null,0,Instant.now()));
        ready=frames.poll(200,TimeUnit.MILLISECONDS);
      }
      assertNotNull(ready); frames.clear();
      add("192.168.50.2","02-11-22-33-44-55");
      var frame=frames.poll(5,TimeUnit.SECONDS);
      assertNotNull(frame); assertTrue(frame.contains("CONNECTED_DEVICES_CHANGED"));
      assertFalse(frame.contains("02-11-22-33-44-55")); // 알림 프레임에는 식별 정보를 복제하지 않는다.
    } finally { socket.sendClose(1000,"complete").join(); }
  }
}
