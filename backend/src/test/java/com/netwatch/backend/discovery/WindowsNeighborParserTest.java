package com.netwatch.backend.discovery;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class WindowsNeighborParserTest {
  @Test
  void parseFiltersOtherInterfacesIncompleteBroadcastAndInvalidMac() {
    var s = DiscoveryBoundaryTest.scope("192.168.4.102", 24, "ETHERNET");
    var rows =
        WindowsDiscoveryReader.parseNeighbors(
            "N|12|192.168.4.1|02-11-22-33-44-55|Reachable\n"
                + "N|12|192.168.4.2|00-00-00-00-00-00|Incomplete\n"
                + "N|12|192.168.4.255|FF-FF-FF-FF-FF-FF|Permanent\n"
                + "N|7|192.168.4.4|02-11-22-33-44-56|Stale\n"
                + "N|12|8.8.8.8|02-11-22-33-44-56|Stale\n"
                + "N|12|192.168.4.5|01-11-22-33-44-56|Stale",
            s);
    assertEquals(1, rows.size());
    assertEquals("REACHABLE", rows.getFirst().neighborState());
  }

  @Test
  void sameIpWithDifferentMacIsNotMergedAndExactDuplicatesAreRemoved() {
    var s = DiscoveryBoundaryTest.scope("192.168.4.102", 24, "ETHERNET");
    var rows =
        WindowsDiscoveryReader.parseNeighbors(
            "N|12|192.168.4.9|02-11-22-33-44-55|Stale\n"
                + "N|12|192.168.4.9|02-11-22-33-44-56|Stale\n"
                + "N|12|192.168.4.9|02-11-22-33-44-55|Stale",
            s);
    assertEquals(2, rows.size());
  }

  @Test
  void emptyCacheDoesNotInventMacOrHosts() {
    assertTrue(
        WindowsDiscoveryReader.parseNeighbors(
                "", DiscoveryBoundaryTest.scope("192.168.4.102", 24, "ETHERNET"))
            .isEmpty());
  }

  @Test
  void routeParserUsesNumericFieldsAndRejectsDamagedProof() throws Exception {
    assertEquals(1, WindowsDiscoveryReader.parseRoutes("R|12|192.168.4.0/24|0.0.0.0|25").size());
    assertThrows(
        java.io.IOException.class,
        () -> WindowsDiscoveryReader.parseRoutes("R|12|192.168.4.0/24|0.0.0.0|invalid"));
  }
}
