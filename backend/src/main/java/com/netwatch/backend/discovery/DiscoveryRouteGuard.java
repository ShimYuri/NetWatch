package com.netwatch.backend.discovery;

import com.netwatch.backend.discovery.DiscoveryNetworkReader.Route;
import java.util.*;

public final class DiscoveryRouteGuard {
  private DiscoveryRouteGuard() {}

  public static void requireDefaultRoute(DiscoveryScope scope, List<Route> routes) {
    var defaults = routes.stream().filter(r -> r.subnet().prefix() == 0).toList();
    long metric = defaults.stream().mapToLong(Route::metric).min().orElse(Long.MAX_VALUE);
    var best = defaults.stream().filter(r -> r.metric() == metric).toList();
    if (best.isEmpty()
        || best.stream()
            .anyMatch(
                r ->
                    r.interfaceIndex() != scope.network().interfaceIndex()
                        || !r.nextHop().equals(scope.network().gateway())))
      throw new IllegalArgumentException("기본 경로 또는 게이트웨이가 변경됐습니다.");
  }

  public static void requireOnLink(DiscoveryScope scope, List<Route> routes) {
    if (!scope.activeAllowed()) throw new IllegalArgumentException("탐색 가능한 사설 인터페이스가 아닙니다.");
    int actualPrefix = Ipv4Subnet.parse(scope.passiveCidr()).prefix();
    for (String ip : Ipv4Subnet.parse(scope.activeCidr()).targets(scope.network().ipv4())) {
      requireTargetOnLink(scope, ip, routes);
    }
  }

  public static void requireTargetOnLink(DiscoveryScope scope, String ip, List<Route> routes) {
    int actualPrefix = Ipv4Subnet.parse(scope.passiveCidr()).prefix();
    if (!scope.passiveAllowed() || !Ipv4Subnet.parse(scope.passiveCidr()).host(ip))
      throw new IllegalArgumentException("허용된 LAN 주소가 아닙니다.");
    var matching = routes.stream().filter(r -> r.subnet().contains(ip)).toList();
    int longest = matching.stream().mapToInt(r -> r.subnet().prefix()).max().orElse(-1);
    long metric =
        matching.stream()
            .filter(r -> r.subnet().prefix() == longest)
            .mapToLong(Route::metric)
            .min()
            .orElse(Long.MAX_VALUE);
    var best =
        matching.stream()
            .filter(r -> r.subnet().prefix() == longest && r.metric() == metric)
            .toList();
    // 더 구체적인 VPN/외부 경로와 동순위 충돌까지 검사한다. 같은 사설 CIDR이라는 사실만 믿지 않는다.
    if (longest < actualPrefix
        || best.isEmpty()
        || best.stream()
            .anyMatch(
                r ->
                    r.interfaceIndex() != scope.network().interfaceIndex()
                        || !r.nextHop().equals("0.0.0.0")))
      throw new IllegalArgumentException("승인 대상의 직접 연결 경로가 바뀌었거나 다른 인터페이스/VPN으로 향합니다.");
  }
}
