package com.netwatch.backend.snmp;

import com.netwatch.backend.traffic.TrafficModels.Observation;
import java.time.Instant;
import java.util.List;

public final class SnmpModels {
  private SnmpModels() {}

  public enum State {
    NOT_CONFIGURED,
    CONNECTED,
    TIMEOUT,
    AUTH_FAILED,
    UNSUPPORTED,
    STALE
  }

  public record Result(
      State state,
      String sysDescr,
      Long uptimeTicks,
      List<Observation> interfaces,
      String errorCode) {}

  public record View(
      long deviceId,
      long version,
      State status,
      boolean enabled,
      boolean configurationReady,
      String profileId,
      String protocol,
      String expectedIp,
      String networkFingerprint,
      Instant approvedAt,
      Instant lastCheckedAt,
      String sysDescr,
      Long uptimeTicks,
      String errorCode,
      String message) {}
}
