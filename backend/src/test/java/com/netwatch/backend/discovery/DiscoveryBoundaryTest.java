package com.netwatch.backend.discovery;

import static org.junit.jupiter.api.Assertions.*;

import com.netwatch.backend.diagnostics.DiagnosticModels.Adapter;
import com.netwatch.backend.localnetwork.LocalNetworkSnapshot;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class DiscoveryBoundaryTest {
  static DiscoveryScope scope(String ip, int prefix, String kind) {
    return DiscoveryScope.from(
        new LocalNetworkSnapshot(
            List.of(new Adapter(12, "LAN", true, false, List.of(ip + "/" + prefix), kind)),
            12,
            "LAN",
            kind,
            ip,
            prefix,
            LocalNetworkSnapshot.mask(prefix),
            Ipv4Subnet.format(Ipv4Subnet.of(ip, prefix).network() + 1),
            true,
            Instant.now(),
            null,
            "observed"));
  }

  @Test
  void onlyWholeRfc1918RangesArePrivate() {
    assertTrue(Ipv4Subnet.parse("10.0.0.0/8").isPrivate());
    assertTrue(Ipv4Subnet.parse("172.16.0.0/12").isPrivate());
    assertTrue(Ipv4Subnet.parse("192.168.0.0/16").isPrivate());
    for (String cidr :
        List.of(
            "10.0.0.0/7",
            "172.0.0.0/12",
            "8.8.8.0/24",
            "100.64.0.0/24",
            "127.0.0.0/24",
            "169.254.0.0/24")) assertFalse(Ipv4Subnet.parse(cidr).isPrivate());
  }

  @Test
  void a24Has253TargetsExcludingLocalNetworkAndBroadcast() {
    var ips = Ipv4Subnet.parse("192.168.4.0/24").targets("192.168.4.102");
    assertEquals(253, ips.size());
    assertFalse(ips.contains("192.168.4.102"));
    assertFalse(ips.contains("192.168.4.255"));
    assertFalse(ips.contains("192.168.4.0"));
  }

  @Test
  void largerPrivateNetworkIsLimitedToLocal24() {
    var s = scope("10.20.30.102", 16, "ETHERNET");
    assertEquals("10.20.0.0/16", s.passiveCidr());
    assertEquals("10.20.30.0/24", s.activeCidr());
    assertEquals(253, s.targetCount());
  }

  @Test
  void smallerSubnetIsNotWidened() {
    var s = scope("192.168.4.6", 28, "WIFI");
    assertEquals("192.168.4.0/28", s.activeCidr());
    assertEquals(13, s.targetCount());
  }

  @Test
  void publicVpnAndUnknownInterfacesAreBlocked() {
    assertFalse(scope("8.8.8.4", 24, "ETHERNET").activeAllowed());
    assertFalse(scope("10.1.1.4", 24, "VPN").activeAllowed());
    assertFalse(scope("10.1.1.4", 24, "VIRTUAL").passiveAllowed());
    assertFalse(scope("10.1.1.4", 24, "UNKNOWN").activeAllowed());
  }

  @Test
  void malformedAddressesNeverResolveHostnames() {
    for (String s : List.of("example.com", "1.2.3.4 & ping", "256.0.0.1", "01.2.3.4"))
      assertThrows(IllegalArgumentException.class, () -> Ipv4Subnet.address(s));
  }

  @Test
  void scopeFingerprintChangesWithAddressOrSubnet() {
    assertNotEquals(
        scope("10.1.1.4", 24, "ETHERNET").fingerprint(),
        scope("10.1.1.5", 24, "ETHERNET").fingerprint());
    assertNotEquals(
        scope("10.1.1.4", 24, "ETHERNET").fingerprint(),
        scope("10.1.1.4", 25, "ETHERNET").fingerprint());
  }

  @Test
  void onLinkRouteAllowsBoundedSubnet() {
    var s = scope("192.168.4.6", 28, "ETHERNET");
    assertDoesNotThrow(
        () ->
            DiscoveryRouteGuard.requireOnLink(
                s,
                List.of(
                    new DiscoveryNetworkReader.Route(
                        12, Ipv4Subnet.parse("192.168.4.0/28"), "0.0.0.0", 25))));
  }

  @Test
  void moreSpecificVpnRouteIsRejected() {
    var s = scope("192.168.4.6", 28, "ETHERNET");
    assertThrows(
        IllegalArgumentException.class,
        () ->
            DiscoveryRouteGuard.requireOnLink(
                s,
                List.of(
                    new DiscoveryNetworkReader.Route(
                        12, Ipv4Subnet.parse("192.168.4.0/28"), "0.0.0.0", 25),
                    new DiscoveryNetworkReader.Route(
                        7, Ipv4Subnet.parse("192.168.4.9/32"), "10.1.1.1", 1))));
  }

  @Test
  void missingOrTiedAlternateRoutesAreRejected() {
    var s = scope("192.168.4.6", 28, "ETHERNET");
    assertThrows(
        IllegalArgumentException.class, () -> DiscoveryRouteGuard.requireOnLink(s, List.of()));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            DiscoveryRouteGuard.requireOnLink(
                s,
                List.of(
                    new DiscoveryNetworkReader.Route(
                        12, Ipv4Subnet.parse("192.168.4.0/28"), "0.0.0.0", 25),
                    new DiscoveryNetworkReader.Route(
                        7, Ipv4Subnet.parse("192.168.4.0/28"), "0.0.0.0", 25))));
  }
}
