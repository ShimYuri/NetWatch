package com.netwatch.backend.discovery;

import java.util.*;

public record Ipv4Subnet(long network, int prefix) {
  public static long address(String value) {
    if (value == null
        || !value.matches(
            "(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])"))
      throw new IllegalArgumentException("올바른 IPv4 주소가 아닙니다.");
    long number = 0;
    for (String octet : value.split("\\.")) number = (number << 8) | Integer.parseInt(octet);
    return number;
  }

  public static Ipv4Subnet of(String ip, int prefix) {
    if (prefix < 0 || prefix > 32) throw new IllegalArgumentException("IPv4 접두 길이를 확인하세요.");
    long mask = prefix == 0 ? 0 : (0xffffffffL << (32 - prefix)) & 0xffffffffL;
    return new Ipv4Subnet(address(ip) & mask, prefix);
  }

  public static Ipv4Subnet parse(String cidr) {
    if (cidr == null || !cidr.matches("[^/]+/(?:[0-9]|[12][0-9]|3[0-2])"))
      throw new IllegalArgumentException("CIDR 형식을 확인하세요.");
    String[] parts = cidr.split("/");
    return of(parts[0], Integer.parseInt(parts[1]));
  }

  public long last() {
    return network + (1L << (32 - prefix)) - 1;
  }

  public boolean contains(long ip) {
    return ip >= network && ip <= last();
  }

  public boolean contains(String ip) {
    return contains(address(ip));
  }

  public boolean host(String ip) {
    long n = address(ip);
    return n > network && n < last();
  }

  private static boolean privateAddress(long n) {
    return (n >>> 24) == 10 || (n >>> 20) == 0xac1 || (n >>> 16) == 0xc0a8;
  }

  public boolean isPrivate() {
    return privateAddress(network) && privateAddress(last());
  }

  public List<String> targets(String localIp) {
    if (!isPrivate() || prefix < 24 || prefix > 30)
      throw new IllegalArgumentException("능동 탐색은 사설망 /24~ /30만 허용합니다.");
    long own = address(localIp);
    List<String> result = new ArrayList<>();
    for (long ip = network + 1; ip < last(); ip++) if (ip != own) result.add(format(ip));
    return result;
  }

  public static String format(long n) {
    return ((n >> 24) & 255) + "." + ((n >> 16) & 255) + "." + ((n >> 8) & 255) + "." + (n & 255);
  }

  @Override
  public String toString() {
    return format(network) + "/" + prefix;
  }
}
