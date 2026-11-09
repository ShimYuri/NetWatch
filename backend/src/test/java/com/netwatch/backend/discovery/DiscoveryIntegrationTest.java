package com.netwatch.backend.discovery;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.netwatch.backend.device.*;
import com.netwatch.backend.diagnostics.DiagnosticModels.Adapter;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import com.netwatch.backend.event.*;
import com.netwatch.backend.localnetwork.*;
import com.netwatch.backend.metric.*;
import com.netwatch.backend.monitoring.*;
import java.net.*;
import java.net.http.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
      "spring.datasource.url=jdbc:h2:mem:discovery-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
      "netwatch.discovery.total-timeout-ms=8000",
      "netwatch.discovery.cooldown-ms=1000",
      "netwatch.discovery.probe-timeout-ms=300"
    })
@ActiveProfiles("test")
class DiscoveryIntegrationTest {
  @Value("${local.server.port}")
  int port;

  @MockitoBean LocalNetworkInventory network;
  @MockitoBean DiscoveryNetworkReader reader;
  @MockitoBean PingCollector ping;
  @Autowired DiscoveryService service;
  @Autowired DiscoveryStore store;
  @Autowired DiscoveryRepository sessions;
  @Autowired DiscoveredDeviceRepository candidates;
  @Autowired DeviceRepository devices;
  @Autowired DeviceMetricRepository metrics;
  @Autowired MonitoringEventRepository events;
  @Autowired DiscoveryProperties config;
  @Autowired DeviceMonitoringService monitoring;

  LocalNetworkSnapshot snapshot() {
    return new LocalNetworkSnapshot(
        List.of(new Adapter(12, "Mock LAN", true, false, List.of("192.168.50.4/29"), "ETHERNET")),
        12,
        "Mock LAN",
        "ETHERNET",
        "192.168.50.4",
        29,
        "255.255.255.248",
        "192.168.50.1",
        true,
        Instant.now(),
        null,
        "Mock only");
  }

  List<DiscoveryNetworkReader.Route> routes() {
    return List.of(
        new DiscoveryNetworkReader.Route(12, Ipv4Subnet.parse("192.168.50.0/29"), "0.0.0.0", 25),
        new DiscoveryNetworkReader.Route(12, Ipv4Subnet.parse("0.0.0.0/0"), "192.168.50.1", 25));
  }

  @BeforeEach
  void prepare() throws Exception {
    candidates.deleteAll();
    sessions.deleteAll();
    metrics.deleteAll();
    events.deleteAll();
    devices.deleteAll();
    ReflectionTestUtils.setField(service, "lastStartedNanos", 0L);
    config.setTotalTimeoutMs(8000);
    config.setProbeTimeoutMs(300);
    when(network.current()).thenReturn(snapshot());
    when(reader.interfaceMatches(any())).thenReturn(true);
    when(reader.routes()).thenReturn(routes());
    when(reader.neighbors(any()))
        .thenReturn(
            List.of(
                new DiscoveryNetworkReader.Neighbor(
                    "192.168.50.2", "02-11-22-33-44-55", 12, "STALE")));
    when(ping.ping(anyString())).thenReturn(new PingResult(true, 2L));
  }

  DiscoveryResponse done(long id) throws Exception {
    for (int i = 0; i < 400; i++) {
      var s = store.get(id);
      if (s.state() != State.RUNNING && s.state() != State.CANCELLING) return s;
      Thread.sleep(25);
    }
    throw new AssertionError("Discovery did not finish");
  }

  DiscoveryResponse active() {
    var scope = service.scope();
    return service.start(Mode.ACTIVE, scope.fingerprint(), scope.activeCidr(), true);
  }

  HttpResponse<String> request(String method, String path, String body) throws Exception {
    return HttpClient.newHttpClient()
        .send(
            HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Content-Type", "application/json")
                .method(
                    method,
                    body == null
                        ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body))
                .build(),
            HttpResponse.BodyHandlers.ofString());
  }

  @Test
  void passiveCacheDoesNotPingOrAutomaticallyCreateMonitoredDevices() throws Exception {
    var result = done(service.start(Mode.PASSIVE, service.scope().fingerprint(), null, false).id());
    assertEquals(State.COMPLETED, result.state());
    assertEquals(3, result.candidates().size());
    assertEquals(0, devices.count());
    verifyNoInteractions(ping);
    var cached =
        result.candidates().stream()
            .filter(c -> c.method() == Method.NEIGHBOR_CACHE)
            .findFirst()
            .orElseThrow();
    assertEquals(ResponseStatus.CACHE_ONLY, cached.responseStatus());
    assertEquals(DeviceType.UNKNOWN, cached.type());
    assertNull(cached.latencyMs());
    assertEquals("STALE", cached.neighborState());
    assertNotNull(cached.lastObservedAt());
    assertNull(result.approvedAt());
  }

  @Test
  void approvalAndCurrentExactScopeAreRequiredBeforeAnyProbe() throws Exception {
    var scope = service.scope();
    assertThrows(
        org.springframework.web.server.ResponseStatusException.class,
        () -> service.start(Mode.ACTIVE, scope.fingerprint(), scope.activeCidr(), false));
    assertThrows(
        org.springframework.web.server.ResponseStatusException.class,
        () -> service.start(Mode.ACTIVE, scope.fingerprint(), "8.8.8.0/24", true));
    assertThrows(
        org.springframework.web.server.ResponseStatusException.class,
        () -> service.start(Mode.ACTIVE, "old-fingerprint", scope.activeCidr(), true));
    assertEquals(
        400,
        request(
                "POST",
                "/api/discovery/active",
                "{\"approved\":false,\"fingerprint\":\"x\",\"cidr\":\"192.168.50.0/29\"}")
            .statusCode());
    verifyNoInteractions(ping);
    assertEquals(0, sessions.count());
  }

  @Test
  void activeTargetsAreBoundedPacedAndAllResultsAreStored() throws Exception {
    List<Long> starts = new CopyOnWriteArrayList<>();
    AtomicInteger inFlight = new AtomicInteger(), maximum = new AtomicInteger();
    when(ping.ping(anyString()))
        .thenAnswer(
            invocation -> {
              starts.add(System.nanoTime());
              maximum.accumulateAndGet(inFlight.incrementAndGet(), Math::max);
              try {
                Thread.sleep(30);
                return new PingResult(true, 0L);
              } finally {
                inFlight.decrementAndGet();
              }
            });
    var result = done(active().id());
    assertEquals(State.COMPLETED, result.state());
    assertEquals(5, result.totalCount());
    assertEquals(5, result.processedCount());
    assertEquals(7, result.candidates().size());
    assertNotNull(result.approvedAt());
    assertTrue(maximum.get() <= 4);
    assertEquals(0, devices.count());
    for (int i = 1; i < starts.size(); i++)
      assertTrue(
          starts.get(i) - starts.get(i - 1) >= TimeUnit.MILLISECONDS.toNanos(200),
          "IP 요청은 초당 4회 이하여야 함");
    verify(ping, never()).ping("192.168.50.4");
    verify(ping, never()).ping("192.168.50.0");
    verify(ping, never()).ping("192.168.50.7");
  }

  @Test
  void noResponseAndCollectorFailureDoNotMeanDeviceAbsence() throws Exception {
    when(ping.ping("192.168.50.2")).thenReturn(new PingResult(false, null));
    when(ping.ping("192.168.50.3")).thenReturn(PingResult.error("EXECUTION_ERROR"));
    var result = done(active().id());
    assertTrue(
        result.candidates().stream()
            .anyMatch(
                c -> c.responseStatus() == ResponseStatus.NO_RESPONSE && c.latencyMs() == null));
    assertTrue(
        result.candidates().stream()
            .anyMatch(
                c ->
                    c.responseStatus() == ResponseStatus.ERROR
                        && c.errorCode().equals("EXECUTION_ERROR")));
  }

  @Test
  void cancellationStopsFurtherRequestsAndPreservesHistory() throws Exception {
    CountDownLatch entered = new CountDownLatch(1);
    when(ping.ping(anyString()))
        .thenAnswer(
            i -> {
              entered.countDown();
              Thread.sleep(5000);
              return new PingResult(true, 2L);
            });
    var run = active();
    assertTrue(entered.await(3, TimeUnit.SECONDS));
    service.cancel(run.id());
    var result = done(run.id());
    assertEquals(State.CANCELLED, result.state());
    assertTrue(result.processedCount() < result.totalCount());
    assertFalse(result.candidates().isEmpty());
    assertEquals(State.CANCELLED, service.cancel(run.id()).state());
  }

  @Test
  void changingInterfaceStopsWithoutProbingUnapprovedNetwork() throws Exception {
    when(reader.interfaceMatches(any())).thenReturn(false);
    var result = done(active().id());
    assertEquals(State.NETWORK_CHANGED, result.state());
    verifyNoInteractions(ping);
  }

  @Test
  void changedOrAmbiguousDefaultRouteStopsBeforePing() throws Exception {
    when(reader.routes())
        .thenReturn(
            List.of(
                new DiscoveryNetworkReader.Route(7, Ipv4Subnet.parse("0.0.0.0/0"), "10.0.0.1", 1)));
    var result = done(active().id());
    assertEquals(State.NETWORK_CHANGED, result.state());
    verifyNoInteractions(ping);
  }

  @Test
  void wholeDeadlineInterruptsBlockedWindowsRead() throws Exception {
    config.setTotalTimeoutMs(1000);
    when(reader.routes())
        .thenAnswer(
            i -> {
              Thread.sleep(5000);
              return routes();
            });
    long start = System.nanoTime();
    var result = done(active().id());
    assertEquals(State.TIMED_OUT, result.state());
    assertTrue(System.nanoTime() - start < TimeUnit.SECONDS.toNanos(3));
    verifyNoInteractions(ping);
  }

  @Test
  void probeTimeoutIsStoredAsUnknownCollectionError() throws Exception {
    config.setProbeTimeoutMs(100);
    when(ping.ping(anyString()))
        .thenAnswer(
            i -> {
              Thread.sleep(1000);
              return new PingResult(true, 2L);
            });
    var result = done(active().id());
    assertTrue(result.candidates().stream().anyMatch(c -> "PROBE_TIMEOUT".equals(c.errorCode())));
  }

  @Test
  void duplicatesAreBlockedAndCooldownIsEnforced() throws Exception {
    CountDownLatch entered = new CountDownLatch(1);
    when(reader.neighbors(any()))
        .thenAnswer(
            i -> {
              entered.countDown();
              Thread.sleep(500);
              return List.of();
            });
    var run = service.start(Mode.PASSIVE, service.scope().fingerprint(), null, false);
    assertTrue(entered.await(2, TimeUnit.SECONDS));
    assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> active());
    done(run.id());
    assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> active());
  }

  @Test
  void existingCrudRegistersUnknownCandidateWithoutCopyingOnlineState() throws Exception {
    var result = done(service.start(Mode.PASSIVE, service.scope().fingerprint(), null, false).id());
    String body =
        "{\"name\":\"Reviewed"
            + " candidate\",\"type\":\"UNKNOWN\",\"ipAddress\":\"192.168.50.2\",\"collectionMode\":\"PING\",\"simulationScenario\":\"NORMAL\",\"snmpEnabled\":false}";
    var response = request("POST", "/api/devices", body);
    assertEquals(201, response.statusCode());
    assertTrue(response.body().contains("\"status\":\"UNKNOWN\""));
    assertEquals(409, request("POST", "/api/devices", body).statusCode());
    var registered =
        store.get(result.id()).candidates().stream()
            .filter(c -> c.ipAddress().equals("192.168.50.2"))
            .findFirst()
            .orElseThrow();
    assertEquals("EXISTING_IP", registered.registrationState());
    assertNotNull(registered.monitoredDeviceId());
    assertEquals(1, devices.count());
    // 승인 등록 후에는 기존 수집·이벤트·WebSocket 발행 경로를 그대로 사용한다. Ping은 Mock이다.
    monitoring.monitorDevice(registered.monitoredDeviceId());
    assertEquals(
        DeviceStatus.ONLINE,
        devices.findById(registered.monitoredDeviceId()).orElseThrow().getStatus());
    assertEquals(CollectionMode.PING, metrics.findAll().getFirst().getDataSource());
  }

  @Test
  void archivedIpRemainsBlockedAndSessionHistoryIsPersisted() throws Exception {
    var d =
        devices.saveAndFlush(
            new Device("archived", DeviceType.SERVER, "192.168.50.2", null, false));
    d.archive();
    devices.saveAndFlush(d);
    var run = done(service.start(Mode.PASSIVE, service.scope().fingerprint(), null, false).id());
    assertTrue(
        store.get(run.id()).candidates().stream()
            .anyMatch(c -> c.registrationState().equals("ARCHIVED_IP")));
    assertFalse(store.history(null).isEmpty());
    assertEquals(200, request("GET", "/api/discovery/sessions/" + run.id(), null).statusCode());
    assertEquals(404, request("GET", "/api/discovery/sessions/999999", null).statusCode());
  }

  @Test
  void readerErrorsPreserveBaselineFacts() throws Exception {
    when(reader.neighbors(any())).thenThrow(new java.io.IOException());
    var result = done(service.start(Mode.PASSIVE, service.scope().fingerprint(), null, false).id());
    assertEquals(State.FAILED, result.state());
    assertEquals(2, result.candidates().size());
    verifyNoInteractions(ping);
  }

  @Test
  void cancellationPreservesAResponseCompletedDuringBatchLaunch() throws Exception {
    CountDownLatch firstDone = new CountDownLatch(1);
    when(ping.ping(anyString()))
        .thenAnswer(
            invocation -> {
              if (invocation.getArgument(0).equals("192.168.50.1")) {
                firstDone.countDown();
                return new PingResult(true, 1L);
              }
              Thread.sleep(5000);
              return new PingResult(true, 2L);
            });
    var run = active();
    assertTrue(firstDone.await(3, TimeUnit.SECONDS));
    Thread.sleep(50);
    service.cancel(run.id());
    var result = done(run.id());
    assertEquals(State.CANCELLED, result.state());
    assertTrue(
        result.candidates().stream()
            .anyMatch(
                c -> c.method() == Method.ICMP && c.responseStatus() == ResponseStatus.RESPONDED));
  }

  @Test
  void networkChangeDuringLastProbeCannotFinishAsCompleted() throws Exception {
    when(ping.ping("192.168.50.6"))
        .thenAnswer(
            invocation -> {
              when(reader.interfaceMatches(any())).thenReturn(false);
              return new PingResult(true, 2L);
            });
    var result = done(active().id());
    assertEquals(State.NETWORK_CHANGED, result.state());
    assertFalse(result.candidates().isEmpty());
  }

  @Test
  void cancellationAndResultWritesAreSerializedWithoutLosingObservations() throws Exception {
    try (var executor = Executors.newFixedThreadPool(2)) {
      for (int trial = 0; trial < 8; trial++) {
        var run = store.create(Mode.PASSIVE, service.scope(), config);
        var ready = new CountDownLatch(1);
        var append =
            executor.submit(
                () -> {
                  ready.await();
                  store.append(
                      run.id(),
                      List.of(
                          new Observation(
                              "192.168.50.2",
                              null,
                              null,
                              DeviceType.UNKNOWN,
                              Method.NEIGHBOR_CACHE,
                              ResponseStatus.CACHE_ONLY,
                              "STALE",
                              null,
                              Instant.now(),
                              "Mock cache",
                              null)));
                  return null;
                });
        var cancel =
            executor.submit(
                () -> {
                  ready.await();
                  store.cancelling(run.id());
                  return null;
                });
        ready.countDown();
        append.get(3, TimeUnit.SECONDS);
        cancel.get(3, TimeUnit.SECONDS);
        store.finish(run.id(), State.CANCELLED, "Mock cancellation");
        var result = store.get(run.id());
        assertEquals(State.CANCELLED, result.state());
        assertEquals(1, result.resultCount());
        assertEquals(1, result.candidates().size());
      }
    }
  }
}
