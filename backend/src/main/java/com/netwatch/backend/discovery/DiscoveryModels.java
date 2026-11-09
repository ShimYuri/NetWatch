package com.netwatch.backend.discovery;

import com.netwatch.backend.device.DeviceType;
import java.time.Instant;

public final class DiscoveryModels {
  private DiscoveryModels() {}

  public enum Mode {
    PASSIVE,
    ACTIVE
  }

  public enum State {
    RUNNING,
    CANCELLING,
    COMPLETED,
    CANCELLED,
    TIMED_OUT,
    NETWORK_CHANGED,
    FAILED,
    INTERRUPTED
  }

  public enum Method {
    NEIGHBOR_CACHE,
    LOCAL_INTERFACE,
    GATEWAY,
    ICMP
  }

  public enum ResponseStatus {
    CACHE_ONLY,
    LOCAL_OBSERVED,
    UNTESTED,
    RESPONDED,
    NO_RESPONSE,
    ERROR
  }

  public record Observation(
      String ipAddress,
      String macAddress,
      String name,
      DeviceType type,
      Method method,
      ResponseStatus responseStatus,
      String neighborState,
      Long latencyMs,
      Instant observedAt,
      String message,
      String errorCode) {}
}
