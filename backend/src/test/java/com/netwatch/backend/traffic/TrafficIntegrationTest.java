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
}
