package com.netwatch.backend.discovery;

import com.netwatch.backend.localnetwork.LocalNetworkSnapshot;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

public record DiscoveryScope(
    LocalNetworkSnapshot network,
    String passiveCidr,
    String activeCidr,
    String fingerprint,
    boolean passiveAllowed,
    boolean activeAllowed,
    int targetCount,
    String blockedReason) {
  public static DiscoveryScope from(LocalNetworkSnapshot info) {
    String reason = null;
    Ipv4Subnet subnet = null, active = null;
    try {
      if (info.error() != null
          || !info.connected()
          || info.interfaceIndex() == null
          || info.gateway() == null) reason = "활성 인터페이스·IPv4·게이트웨이를 확인하지 못했습니다.";
      else {
        subnet = Ipv4Subnet.of(info.ipv4(), info.prefixLength());
        boolean physical =
            info.interfaces().stream()
                .anyMatch(a -> a.index() == info.interfaceIndex() && !a.virtual());
        if (!physical
            || !(info.interfaceKind().equals("ETHERNET") || info.interfaceKind().equals("WIFI")))
          reason = "확인된 Ethernet/Wi-Fi만 탐색합니다. VPN·가상·종류 불명 인터페이스는 제외합니다.";
        else if (!subnet.isPrivate()) reason = "RFC1918 사설망만 탐색할 수 있습니다. 공인망은 제외합니다.";
        else if (!subnet.host(info.ipv4()) || !subnet.host(info.gateway()))
          reason = "IPv4와 게이트웨이가 같은 유효한 로컬 서브넷인지 확인하세요.";
        else if (subnet.prefix() > 30) reason = "현재 연결은 탐색 가능한 LAN 서브넷이 아닙니다.";
        else active = Ipv4Subnet.of(info.ipv4(), Math.max(24, subnet.prefix()));
      }
    } catch (IllegalArgumentException | NullPointerException ex) {
      reason = "네트워크 주소 정보를 확인할 수 없습니다.";
    }
    String fingerprint =
        digest(
            String.join(
                "\n",
                String.valueOf(info.interfaceIndex()),
                String.valueOf(info.interfaceName()),
                info.interfaceKind(),
                String.valueOf(info.ipv4()),
                String.valueOf(info.prefixLength()),
                String.valueOf(info.gateway()),
                String.valueOf(active)));
    return new DiscoveryScope(
        info,
        subnet == null ? null : subnet.toString(),
        active == null ? null : active.toString(),
        fingerprint,
        reason == null,
        reason == null,
        active == null ? 0 : active.targets(info.ipv4()).size(),
        reason);
  }

  private static String digest(String text) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException ex) {
      throw new IllegalStateException(ex);
    }
  }
}
