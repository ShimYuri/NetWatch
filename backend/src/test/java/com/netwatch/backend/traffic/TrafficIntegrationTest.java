package com.netwatch.backend.traffic;

import static com.netwatch.backend.traffic.TrafficModels.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.netwatch.backend.device.*;
import com.netwatch.backend.localnetwork.*;
import com.netwatch.backend.websocket.CommittedMessagePublisher;
import java.math.BigInteger;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.*;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "spring.datasource.url=jdbc:h2:mem:traffic-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class TrafficIntegrationTest {
  @Autowired DeviceRepository devices;
  @Autowired TrafficStore store;
  @Autowired TrafficRepository metrics;
  @Autowired LocalTrafficService local;
  @MockitoBean LocalTrafficReader reader;
  @MockitoBean LocalNetworkInventory network;
  @MockitoSpyBean CommittedMessagePublisher publisher;

  Observation sample(long second, String rx) {
    return new Observation(
        "test-nic",
        "Mock Ethernet",
        "ETHERNET",
        true,
        true,
        new BigInteger(rx),
        BigInteger.valueOf(200),
        null,
        null,
        null,
        null,
        64,
        "epoch",
        Instant.now().minusSeconds(second),
        Source.LOCAL_OS,
        null);
  }

  @Test
  void persistenceAndCommittedTrafficTopicPreserveNullBaseline() {
    var d =
        devices.saveAndFlush(
            new Device("Traffic mock", DeviceType.COMPUTER, "192.0.2.73", null, false));
    var first = store.record(d.getId(), List.of(sample(10, "100"))).getFirst();
    assertNull(first.rxMbps());
    var next = store.record(d.getId(), List.of(sample(0, "1000100"))).getFirst();
    assertEquals(Status.OK, next.status());
    assertTrue(next.rxMbps() > 0);
    assertEquals("LOCAL_OS", next.dataSource().name());
    assertTrue(store.latest().stream().anyMatch(m -> m.id().equals(next.id())));
    assertEquals(2, store.history(d.getId(), 15).size());
    verify(publisher).send("/topic/traffic", next);
    assertEquals(DeviceStatus.UNKNOWN, devices.findById(d.getId()).orElseThrow().getStatus());
  }

  @Test
  void archivedDeviceCannotReceiveNewTraffic() {
    var d =
        devices.saveAndFlush(
            new Device("Archived traffic", DeviceType.COMPUTER, "192.0.2.74", null, false));
    d.archive();
    devices.saveAndFlush(d);
    assertTrue(store.record(d.getId(), List.of(sample(0, "10"))).isEmpty());
  }

  @org.springframework.beans.factory.annotation.Value("${local.server.port}")
  int port;

  @Test
  void actualStompConnectionReceivesCommittedTrafficSample() throws Exception {
    var d =
        devices.saveAndFlush(
            new Device("Socket traffic", DeviceType.COMPUTER, "192.0.2.75", null, false));
    var frames = new java.util.concurrent.LinkedBlockingQueue<String>();
    var socket =
        java.net.http.HttpClient.newHttpClient()
            .newWebSocketBuilder()
            .header("Origin", "http://localhost:5173")
            .buildAsync(
                java.net.URI.create("ws://localhost:" + port + "/ws"),
                new java.net.http.WebSocket.Listener() {
                  StringBuilder text = new StringBuilder();

                  public void onOpen(java.net.http.WebSocket ws) {
                    ws.request(1);
                  }

                  public java.util.concurrent.CompletionStage<?> onText(
                      java.net.http.WebSocket ws, CharSequence data, boolean last) {
                    text.append(data);
                    if (last) {
                      frames.add(text.toString());
                      text.setLength(0);
                    }
                    ws.request(1);
                    return null;
                  }
                })
            .get(5, java.util.concurrent.TimeUnit.SECONDS);
    try {
      socket.sendText("CONNECT\naccept-version:1.2\nheart-beat:0,0\n\n\0", true).join();
      assertTrue(frames.poll(5, java.util.concurrent.TimeUnit.SECONDS).startsWith("CONNECTED"));
      socket.sendText("SUBSCRIBE\nid:traffic-test\ndestination:/topic/traffic\n\n\0", true).join();
      String frame = null;
      for (int retry = 0; retry < 20 && frame == null; retry++) {
        store.record(d.getId(), List.of(sample(0, "100")));
        frame = frames.poll(200, java.util.concurrent.TimeUnit.MILLISECONDS);
      }
      assertNotNull(frame);
      assertTrue(frame.contains("LOCAL_OS"));
      assertTrue(frame.contains("INTERFACE_TRAFFIC"));
      assertTrue(frame.contains("\"deviceId\":" + d.getId()));
    } finally {
      socket.sendClose(1000, "complete").join();
    }
  }

  @Test
  void localCollectorErrorInvalidatesRateBaseline() throws Exception {
    var d = new Device("Local traffic", DeviceType.COMPUTER, "192.0.2.76", null, false);
    d.bindLocal("LOCAL_HOST");
    d.configure(
        d.getName(),
        d.getType(),
        d.getIpAddress(),
        null,
        false,
        CollectionMode.LOCAL_INTERFACE,
        SimulationScenario.NORMAL);
    devices.saveAndFlush(d);
    when(network.current()).thenReturn(org.mockito.Mockito.mock(LocalNetworkSnapshot.class));
    when(reader.read(any())).thenReturn(List.of(sample(10, "100")));
    local.collect();
    when(reader.read(any())).thenThrow(new java.io.IOException());
    local.collect();
    assertTrue(
        store.history(d.getId(), 15).stream()
            .anyMatch(m -> m.status() == Status.ERROR && m.rxMbps() == null));
    doReturn(List.of(sample(0, "1000100"))).when(reader).read(any());
    local.collect();
    assertEquals(Status.BASELINE, store.history(d.getId(), 15).getLast().status());
  }
}
