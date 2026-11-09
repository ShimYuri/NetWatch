package com.netwatch.backend.diagnostics;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class SystemNetworkProbeTest {
    @Test void numericRouteParsingIgnoresLocalizedTextAndSortsCombinedMetric(){var r=SystemNetworkProbe.parseRoutes("오류 안내\r\n7|192.0.2.1|80\r\n5|192.0.2.2|15\r\n7|0.0.0.0|1\r\n1|999.1.1.1|2");assertEquals(2,r.size());assertEquals(5,r.getFirst().interfaceIndex());assertEquals(15,r.getFirst().metric());}
    @Test void targetsCannotContainShellSyntax(){assertTrue(SystemNetworkProbe.validIpv4("127.0.0.1"));assertFalse(SystemNetworkProbe.validIpv4("1.1.1.1 & whoami"));assertFalse(SystemNetworkProbe.validIpv4("example.com"));assertFalse(SystemNetworkProbe.validIpv4("256.0.0.1"));}
}
