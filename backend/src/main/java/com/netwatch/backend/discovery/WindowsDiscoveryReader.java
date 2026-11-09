package com.netwatch.backend.discovery;

import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.stereotype.Component;

@Component
public class WindowsDiscoveryReader implements DiscoveryNetworkReader {
  // 읽기 전용 상수 명령만 실행한다. 인터페이스 인덱스는 검증된 정수 환경 변수로 전달한다.
  private static final String NEIGHBORS =
      """
$ErrorActionPreference='Stop'; Get-NetNeighbor -AddressFamily IPv4 -InterfaceIndex ([int]$env:NETWATCH_DISCOVERY_IFINDEX) | ForEach-Object { 'N|{0}|{1}|{2}|{3}' -f $_.InterfaceIndex,$_.IPAddress,$_.LinkLayerAddress,$_.State }
""";
  private static final String ROUTES =
      """
$ErrorActionPreference='Stop'; Get-NetRoute -AddressFamily IPv4 -PolicyStore ActiveStore | ForEach-Object { 'R|{0}|{1}|{2}|{3}' -f $_.InterfaceIndex,$_.DestinationPrefix,$_.NextHop,([long]$_.RouteMetric+[long]$_.InterfaceMetric) }
""";
  private final Set<Process> processes = ConcurrentHashMap.newKeySet();
  private volatile boolean closing;

  private String read(String script, Integer interfaceIndex) throws Exception {
    if (closing) throw new IllegalStateException("탐색 수집기가 종료 중입니다.");
    if (!System.getProperty("os.name").toLowerCase(Locale.ROOT).contains("win"))
      throw new UnsupportedOperationException("Windows에서만 지원합니다.");
    var builder =
        new ProcessBuilder(
                "powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script)
            .redirectErrorStream(true);
    if (interfaceIndex != null) {
      if (interfaceIndex < 1) throw new IllegalArgumentException();
      builder.environment().put("NETWATCH_DISCOVERY_IFINDEX", interfaceIndex.toString());
    }
    Process process = builder.start();
    processes.add(process);
    // 출력을 동시에 읽어 큰 이웃 캐시가 프로세스 파이프를 막지 않도록 한다.
    FutureTask<byte[]> output = new FutureTask<>(() -> process.getInputStream().readNBytes(131073));
    Thread.ofVirtual().name("discovery-command-output").start(output);
    try {
      if (closing) throw new IllegalStateException("탐색 수집기가 종료 중입니다.");
      if (!process.waitFor(5000, TimeUnit.MILLISECONDS))
        throw new TimeoutException("Windows 조회 제한 시간 초과");
      byte[] bytes = output.get(1000, TimeUnit.MILLISECONDS);
      if (bytes.length > 131072 || process.exitValue() != 0)
        throw new java.io.IOException("Windows 네트워크 조회 실패");
      return new String(bytes, StandardCharsets.ISO_8859_1);
    } finally {
      output.cancel(true);
      processes.remove(process);
      process.destroyForcibly();
      try {
        process.getInputStream().close();
        process.getErrorStream().close();
        process.getOutputStream().close();
      } catch (java.io.IOException ignored) {
      }
    }
  }

  @Override
  public List<Neighbor> neighbors(DiscoveryScope scope) throws Exception {
    return parseNeighbors(read(NEIGHBORS, scope.network().interfaceIndex()), scope);
  }

  @Override
  public boolean interfaceMatches(DiscoveryScope scope) throws Exception {
    // 매 요청 전에는 저비용 Java 조회로 현재 주소·접두 길이·인터페이스를 대조한다.
    var n = java.net.NetworkInterface.getByIndex(scope.network().interfaceIndex());
    return n != null
        && n.isUp()
        && !n.isVirtual()
        && Objects.equals(n.getDisplayName(), scope.network().interfaceName())
        && n.getInterfaceAddresses().stream()
            .anyMatch(
                a ->
                    a.getAddress() instanceof java.net.Inet4Address
                        && a.getAddress().getHostAddress().equals(scope.network().ipv4())
                        && a.getNetworkPrefixLength() == scope.network().prefixLength());
  }

  @Override
  public List<Route> routes() throws Exception {
    return parseRoutes(read(ROUTES, null));
  }

  static List<Neighbor> parseNeighbors(String output, DiscoveryScope scope) {
    if (!scope.passiveAllowed()) return List.of();
    var subnet = Ipv4Subnet.parse(scope.passiveCidr());
    Set<Neighbor> found = new LinkedHashSet<>();
    for (String row : output.split("\\R")) {
      String[] fields = row.trim().split("\\|", -1);
      if (fields.length != 5 || !fields[0].equals("N") || !fields[1].matches("[0-9]{1,9}"))
        continue;
      try {
        int index = Integer.parseInt(fields[1]);
        String mac = fields[3].replace(':', '-').toUpperCase(Locale.ROOT),
            state = fields[4].toUpperCase(Locale.ROOT);
        if (index != scope.network().interfaceIndex()
            || !subnet.host(fields[2])
            || !validMac(mac)
            || !Set.of("REACHABLE", "STALE", "DELAY", "PROBE", "PERMANENT", "UNREACHABLE")
                .contains(state)) continue;
        // 같은 세션 안의 완전히 같은 관측만 제거한다. IP/MAC 하나만으로 장비를 병합하지 않는다.
        found.add(new Neighbor(fields[2], mac, index, state));
      } catch (IllegalArgumentException ignored) {
        /* 손상된 캐시 행은 제외 */
      }
    }
    return found.stream().limit(512).toList();
  }

  static boolean validMac(String mac) {
    return mac.matches("(?:[0-9A-F]{2}-){5}[0-9A-F]{2}")
        && !mac.equals("00-00-00-00-00-00")
        && (Integer.parseInt(mac.substring(0, 2), 16) & 1) == 0;
  }

  static List<Route> parseRoutes(String output) throws java.io.IOException {
    List<Route> routes = new ArrayList<>();
    for (String row : output.split("\\R")) {
      if (!row.startsWith("R|")) continue;
      String[] fields = row.split("\\|", -1);
      try {
        if (fields.length != 5
            || !fields[1].matches("[0-9]{1,9}")
            || !fields[4].matches("[0-9]{1,12}")) throw new IllegalArgumentException();
        Ipv4Subnet.address(fields[3]);
        routes.add(
            new Route(
                Integer.parseInt(fields[1]),
                Ipv4Subnet.parse(fields[2]),
                fields[3],
                Long.parseLong(fields[4])));
      } catch (IllegalArgumentException ex) {
        throw new java.io.IOException("라우팅 행을 검증할 수 없습니다.");
      }
    }
    if (routes.isEmpty()) throw new java.io.IOException("라우팅 정보를 확인할 수 없습니다.");
    return routes;
  }

  @PreDestroy
  public void close() {
    closing = true;
    processes.forEach(Process::destroyForcibly);
  }
}
