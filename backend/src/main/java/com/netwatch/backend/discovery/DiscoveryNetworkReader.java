package com.netwatch.backend.discovery;

import java.util.List;

public interface DiscoveryNetworkReader {
  record Neighbor(String ipAddress, String macAddress, int interfaceIndex, String neighborState) {}

  record Route(int interfaceIndex, Ipv4Subnet subnet, String nextHop, long metric) {}

  List<Neighbor> neighbors(DiscoveryScope scope) throws Exception;

  List<Route> routes() throws Exception;

  boolean interfaceMatches(DiscoveryScope scope) throws Exception;
}
