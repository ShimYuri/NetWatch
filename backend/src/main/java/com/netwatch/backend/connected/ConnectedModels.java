package com.netwatch.backend.connected;

import com.netwatch.backend.device.DeviceType;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import java.time.Instant;
import java.util.List;

public final class ConnectedModels {
  private ConnectedModels() {}
  public enum Status { LOCAL, RESPONDING, OBSERVED, STALE, UNKNOWN }
  public enum Connection { UNKNOWN, WIRED, WIRELESS, OTHER }
  public record Row(long id, long version, String networkKey, String networkCidr,
      String ipAddress, String macAddress, String hostname, String userName, String observedName,
      DeviceType deviceType, String typeSource, Connection connectionType, String connectionSource,
      String notes, boolean confirmed, Instant firstSeenAt, Instant lastSeenAt,
      Instant lastRespondedAt, Instant lastCheckedAt, String responseSource, String pingStatus,
      Method discoveryMethod, String neighborState, Status status, boolean currentNetwork,
      Long monitoredDeviceId, String registrationState, boolean identityUncertain, long discoveryCount) {}
  public record Event(long id, long candidateId, String ipAddress, Instant createdAt, String message) {}
  public record Summary(int discovered, int responding, int observed, int newCandidates, int monitored) {}
  public record Snapshot(long revision, Instant generatedAt, String currentNetworkKey, String networkCidr,
      boolean scopeAvailable, long totalStored, boolean truncated, Instant lastScanAt,
      String lastScanState, Summary summary, List<Row> devices, List<Event> events, ObservationPolicyView automaticObservation) {}
  public record Evidence(long id, Long sessionId, String ipAddress, String macAddress,
      Method method, ResponseStatus responseStatus, String neighborState, Instant observedAt,
      Long latencyMs, String errorCode, String source, Instant lastObservedAt, long occurrences) {}
  public record Detail(Row device, List<Evidence> history, List<Long> possibleRelatedIds, List<Address> addressHistory) {}
  public record Address(String ipAddress,String macAddress,Instant firstSeenAt,Instant lastSeenAt,long observations) {}
  public record DeletionPreview(long revision,long candidates,long observationRows,long events) {}
  public record Change(String type, String reason, Long candidateId, long revision, Instant occurredAt) {}
}
