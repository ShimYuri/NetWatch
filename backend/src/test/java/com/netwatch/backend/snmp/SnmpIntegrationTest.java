package com.netwatch.backend.snmp;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.netwatch.backend.device.*;
import com.netwatch.backend.diagnostics.DiagnosticModels.Adapter;
import com.netwatch.backend.discovery.*;
import com.netwatch.backend.localnetwork.*;
import com.netwatch.backend.snmp.SnmpModels.*;
import com.netwatch.backend.traffic.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
    properties = "spring.datasource.url=jdbc:h2:mem:snmp-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class SnmpIntegrationTest {
  @Autowired DeviceRepository devices;
  @Autowired SnmpService service;
  @Autowired SnmpProperties properties;
  @Autowired SnmpRepository enrollments;
  @Autowired ObjectMapper mapper;
  @MockitoBean SnmpReader reader;
  @MockitoBean LocalNetworkInventory network;
  @MockitoBean DiscoveryNetworkReader routes;
  Device device;
  SnmpProperties.Profile profile;

  LocalNetworkSnapshot lan() {
    return new LocalNetworkSnapshot(
        List.of(new Adapter(12, "Mock LAN", true, false, List.of("192.168.50.4/24"), "ETHERNET")),
        12,
        "Mock LAN",
        "ETHERNET",
        "192.168.50.4",
        24,
        "255.255.255.0",
        "192.168.50.1",
        true,
        Instant.now(),
        null,
        "");
  }

  @BeforeEach
  void setup() throws Exception {
    trafficRepository.deleteAll();
    enrollments.deleteAll();
    devices.deleteAll();
    properties.getProfiles().clear();
    device =
        devices.saveAndFlush(
            new Device("SNMP Mock", DeviceType.ROUTER, "192.168.50.2", null, false));
    profile = SnmpAgentTest.profile();
    profile.setDeviceId(device.getId());
    profile.setExpectedIp(device.getIpAddress());
    properties.getProfiles().put("test", profile);
    when(network.current()).thenReturn(lan());
    when(routes.interfaceMatches(any())).thenReturn(true);
    when(routes.routes())
        .thenReturn(
            List.of(
                new DiscoveryNetworkReader.Route(
                    12, Ipv4Subnet.parse("0.0.0.0/0"), "192.168.50.1", 25),
                new DiscoveryNetworkReader.Route(
                    12, Ipv4Subnet.parse("192.168.50.0/24"), "0.0.0.0", 25)));
    when(reader.read(any(), any()))
        .thenReturn(new Result(State.CONNECTED, "Mock only", 100L, List.of(), null));
  }

  View enable() {
    return service.enable(
        device.getId(),
        "test",
        device.getIpAddress(),
        DiscoveryScope.from(lan()).fingerprint(),
        true);
  }

  @Test
  void configAloneNeverSendsRequests() {
    assertEquals(State.NOT_CONFIGURED, service.view(device.getId()).status());
    service.scheduled();
    verifyNoInteractions(reader);
  }

  @Test
  void missingApprovalOrWrongIpBlocksRequest() {
    assertThrows(
        Exception.class,
        () ->
            service.enable(
                device.getId(),
                "test",
                device.getIpAddress(),
                DiscoveryScope.from(lan()).fingerprint(),
                false));
    profile.setExpectedIp("8.8.8.8");
    assertThrows(Exception.class, () -> enable());
    verifyNoInteractions(reader);
  }

  @Test
  void staleNetworkApprovalBlocksRequests() {
    enable();
    clearInvocations(reader);
    when(network.current())
        .thenReturn(
            new LocalNetworkSnapshot(
                List.of(),
                null,
                null,
                "VPN",
                null,
                null,
                null,
                null,
                false,
                Instant.now(),
                null,
                ""));
    assertEquals(State.STALE, service.view(device.getId()).status());
    assertThrows(Exception.class, () -> service.collect(device.getId()));
    verifyNoInteractions(reader);
  }

  @Test
  void statusesDoNotModifyPingStateAndSecretsNeverAppearInView() throws Exception {
    for (var state :
        List.of(State.CONNECTED, State.TIMEOUT, State.AUTH_FAILED, State.UNSUPPORTED)) {
      when(reader.read(any(), any()))
          .thenReturn(
              new Result(
                  state,
                  "Mock only",
                  100L,
                  List.of(),
                  state == State.CONNECTED ? null : "MOCK_ERROR"));
      var view = enable();
      assertEquals(state, view.status());
      assertEquals(
          DeviceStatus.UNKNOWN, devices.findById(device.getId()).orElseThrow().getStatus());
      String json = mapper.writeValueAsString(view);
      assertFalse(json.contains(SnmpAgentTest.AUTH));
      assertFalse(json.contains(SnmpAgentTest.PRIV));
      assertFalse(json.contains("authPassword"));
    }
  }

  @Test
  void disablingApprovalStopsRequests() {
    enable();
    service.disable(device.getId());
    clearInvocations(reader);
    assertFalse(service.view(device.getId()).enabled());
    assertThrows(Exception.class, () -> service.collect(device.getId()));
    verifyNoInteractions(reader);
  }

  @Test
  void changedRouteIsRejected() throws Exception {
    when(routes.routes())
        .thenReturn(
            List.of(
                new DiscoveryNetworkReader.Route(7, Ipv4Subnet.parse("0.0.0.0/0"), "10.0.0.1", 1)));
    assertThrows(Exception.class, () -> enable());
    verifyNoInteractions(reader);
  }

  @Autowired TrafficStore traffic;
  @Autowired TrafficRepository trafficRepository;

  @Test
  void duplicateProfilesAreRejectedWithoutRequests() {
    properties.getProfiles().put("duplicate", profile);
    assertFalse(service.view(device.getId()).configurationReady());
    assertThrows(Exception.class, () -> enable());
    verifyNoInteractions(reader);
  }

  @Test
  void snmpCounterSamplesUseSeparateStorageAndSource() throws Exception {
    var first =
        new TrafficModels.Observation(
            "ifIndex:1",
            "Mock port",
            "SNMP_INTERFACE",
            false,
            true,
            java.math.BigInteger.valueOf(100),
            java.math.BigInteger.valueOf(100),
            null,
            null,
            null,
            null,
            64,
            "epoch",
            Instant.now().minusSeconds(10),
            TrafficModels.Source.SNMP,
            null);
    when(reader.read(any(), any()))
        .thenReturn(new Result(State.CONNECTED, "Mock", 100L, List.of(first), null));
    enable();
    var next =
        new TrafficModels.Observation(
            "ifIndex:1",
            "Mock port",
            "SNMP_INTERFACE",
            false,
            true,
            java.math.BigInteger.valueOf(1000100),
            java.math.BigInteger.valueOf(2000100),
            null,
            null,
            null,
            null,
            64,
            "epoch",
            Instant.now(),
            TrafficModels.Source.SNMP,
            null);
    when(reader.read(any(), any()))
        .thenReturn(new Result(State.CONNECTED, "Mock", 200L, List.of(next), null));
    service.collect(device.getId());
    var samples = traffic.history(device.getId(), 15);
    assertEquals(2, samples.size());
    assertEquals(TrafficModels.Source.SNMP, samples.getLast().dataSource());
    assertNotNull(samples.getLast().rxMbps());
    assertEquals(DeviceStatus.UNKNOWN, devices.findById(device.getId()).orElseThrow().getStatus());
  }

  @Test
  void changingMonitoringModeRevokesEffectiveSnmpPermission() {
    enable();
    var d = devices.findById(device.getId()).orElseThrow();
    d.configure(
        d.getName(),
        d.getType(),
        d.getIpAddress(),
        null,
        true,
        CollectionMode.SIMULATION,
        SimulationScenario.NORMAL);
    devices.saveAndFlush(d);
    clearInvocations(reader);
    assertFalse(service.view(d.getId()).configurationReady());
    assertThrows(Exception.class, () -> service.collect(d.getId()));
    verifyNoInteractions(reader);
  }

  @Test
  void changingDeviceAndProfileIpRequiresFreshApproval() {
    enable();
    var changed = devices.findById(device.getId()).orElseThrow();
    changed.configure(changed.getName(), changed.getType(), "192.168.50.3", null,
        true, CollectionMode.PING, SimulationScenario.NORMAL);
    devices.saveAndFlush(changed);
    profile.setExpectedIp(changed.getIpAddress());
    clearInvocations(reader);
    assertEquals(State.STALE, service.view(changed.getId()).status());
    assertThrows(Exception.class, () -> service.collect(changed.getId()));
    verifyNoInteractions(reader);
  }

  @Test
  void changingDeviceModeDuringReadStopsNextRequestAndDropsResult() throws Exception {
    enable();
    when(reader.read(any(), any())).thenAnswer(invocation -> {
      var changed = devices.findById(device.getId()).orElseThrow();
      changed.configure(changed.getName(), changed.getType(), changed.getIpAddress(), null,
          true, CollectionMode.SIMULATION, SimulationScenario.NORMAL);
      devices.saveAndFlush(changed);
      ((Runnable) invocation.getArgument(1)).run();
      fail("수집 모드가 바뀐 장비에는 다음 요청을 보내면 안 됩니다.");
      return null;
    });
    var before = enrollments.findById(device.getId()).orElseThrow().lastCheckedAt;
    service.collect(device.getId());
    assertEquals(before, enrollments.findById(device.getId()).orElseThrow().lastCheckedAt);
  }

  @Test
  void moreSpecificVpnRouteDuringReadStopsNextRequest() throws Exception {
    enable();
    when(reader.read(any(), any())).thenAnswer(invocation -> {
      when(routes.routes()).thenReturn(List.of(
          new DiscoveryNetworkReader.Route(12, Ipv4Subnet.parse("0.0.0.0/0"), "192.168.50.1", 25),
          new DiscoveryNetworkReader.Route(12, Ipv4Subnet.parse("192.168.50.0/24"), "0.0.0.0", 25),
          new DiscoveryNetworkReader.Route(7, Ipv4Subnet.parse("192.168.50.2/32"), "0.0.0.0", 1)));
      ((Runnable) invocation.getArgument(1)).run();
      fail("대상이 VPN 경로로 바뀌면 다음 요청을 보내면 안 됩니다.");
      return null;
    });
    assertEquals(State.STALE, service.collect(device.getId()).status());
  }

  @Test
  void changedProfileRequiresFreshApprovalEvenWhenAddressIsSame() {
    enable();
    properties.getProfiles().remove("test");
    properties.getProfiles().put("replacement", profile);
    clearInvocations(reader);
    assertEquals(State.STALE, service.view(device.getId()).status());
    assertThrows(Exception.class, () -> service.collect(device.getId()));
    verifyNoInteractions(reader);
  }
}
