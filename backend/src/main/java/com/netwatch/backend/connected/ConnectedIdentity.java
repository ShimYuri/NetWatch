package com.netwatch.backend.connected;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

public final class ConnectedIdentity {
  private ConnectedIdentity() {}
  public static String digest(String value) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
  }
  // PC의 DHCP 주소 변경만으로 LAN 이력이 분리되지 않도록 승인 fingerprint와 이력 범위를 구분한다.
  public static String network(String iface, String cidr, String gateway) {
    return digest(iface + "\n" + cidr + "\n" + gateway);
  }
  public static String candidate(String network, String ip, String mac, boolean local) {
    return digest(network + "\n" + (local ? "LOCAL_EXECUTION_PC" : ip + "\n" + (mac == null ? "NO_MAC" : mac)));
  }
}
