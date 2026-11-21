package com.netwatch.backend.discovery;

import com.netwatch.backend.device.DeviceType;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import java.time.Instant;
import java.util.List;

public record DiscoveryResponse(
    Long id,
    long version,
    Mode mode,
    State state,
    Instant startedAt,
    Instant completedAt,
    Instant deadlineAt,
    Instant approvedAt,
    int interfaceIndex,
    String interfaceName,
    String localIp,
    String gateway,
    String passiveCidr,
    String activeCidr,
    String fingerprint,
    int concurrency,
    int requestsPerSecond,
    int probeTimeoutMs,
    int totalCount,
    int processedCount,
    int resultCount,
    String message,
    List<Candidate> candidates) {
  public record Candidate(
      Long id,
      String ipAddress,
      String macAddress,
      String name,
      DeviceType type,
      Method method,
      ResponseStatus responseStatus,
      String neighborState,
      Long latencyMs,
      Instant discoveredAt,
      Instant lastObservedAt,
      String message,
      String errorCode,
      Long monitoredDeviceId,
      String registrationState) {}

  public static DiscoveryResponse from(DiscoverySession s, List<Candidate> candidates) {
    return new DiscoveryResponse(
        s.id,
        s.version,
        s.mode,
        s.state,
        s.startedAt,
        s.completedAt,
        s.deadlineAt,
        s.approvedAt,
        s.interfaceIndex,
        s.interfaceName,
        s.localIp,
        s.gateway,
        s.passiveCidr,
        s.activeCidr,
        s.fingerprint,
        s.concurrency,
        s.requestsPerSecond,
        s.probeTimeoutMs,
        s.totalCount,
        s.processedCount,
        s.resultCount,
        s.message,
        candidates);
  }
}
