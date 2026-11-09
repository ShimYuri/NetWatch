package com.netwatch.backend.traffic;

import java.math.BigInteger;
import java.time.Instant;

public final class TrafficModels {
  private TrafficModels() {}

  public enum Source {
    LOCAL_OS,
    SNMP
  }

  public enum Status {
    OK,
    BASELINE,
    COUNTER_RESET,
    GAP,
    DISCONNECTED,
    ERROR,
    UNSUPPORTED
  }

  public record Observation(
      String interfaceId,
      String interfaceName,
      String interfaceKind,
      boolean primaryInterface,
      boolean connected,
      BigInteger rxBytes,
      BigInteger txBytes,
      BigInteger rxPackets,
      BigInteger txPackets,
      BigInteger errors,
      BigInteger discards,
      int counterBits,
      String epoch,
      Instant counterAt,
      Source source,
      String errorCode) {}

  public record Rates(Double rxBytesPerSecond, Double txBytesPerSecond, Status status) {}

  public record Sample(
      Long id,
      long deviceId,
      String interfaceId,
      String interfaceName,
      String interfaceKind,
      boolean primaryInterface,
      boolean connected,
      Source dataSource,
      String metricType,
      String rxBytes,
      String txBytes,
      String rxPackets,
      String txPackets,
      String errors,
      String discards,
      Double rxBytesPerSecond,
      Double txBytesPerSecond,
      Double rxMbps,
      Double txMbps,
      int counterBits,
      Instant counterAt,
      Instant collectedAt,
      Status status,
      String errorCode) {}
}
