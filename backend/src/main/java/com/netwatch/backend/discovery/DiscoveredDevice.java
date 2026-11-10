package com.netwatch.backend.discovery;

import com.netwatch.backend.device.DeviceType;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
    name = "discovered_devices",
    indexes = @Index(name = "idx_discovered_session", columnList = "session_id,id"))
public class DiscoveredDevice {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  Long id;

  @ManyToOne(fetch = FetchType.LAZY)
  @JoinColumn(name = "session_id", nullable = false)
  DiscoverySession session;

  @Column(nullable = false, length = 15)
  String ipAddress;

  @Column(length = 17)
  String macAddress;

  @Column(length = 100)
  String name;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20)
  DeviceType type;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 30)
  Method method;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 30)
  ResponseStatus responseStatus;

  @Column(length = 30)
  String neighborState;

  Long latencyMs;

  @Column(nullable = false)
  Instant discoveredAt;

  @Column(nullable = false)
  Instant lastObservedAt;

  @Column(length = 1200, nullable = false)
  String message;

  @Column(length = 80)
  String errorCode;

  protected DiscoveredDevice() {}

  DiscoveryResponse.Candidate response(Long monitoredId, String registrationState) {
    return new DiscoveryResponse.Candidate(id, ipAddress, macAddress, name, type, method,
        responseStatus, neighborState, latencyMs, discoveredAt, lastObservedAt, message,
        errorCode, monitoredId, registrationState);
  }

  DiscoveredDevice(DiscoverySession session, Observation o) {
    this.session = session;
    ipAddress = o.ipAddress();
    macAddress = o.macAddress();
    name = o.name();
    type = o.type();
    method = o.method();
    responseStatus = o.responseStatus();
    neighborState = o.neighborState();
    latencyMs = o.latencyMs();
    discoveredAt = Instant.now();
    lastObservedAt = o.observedAt();
    message = o.message();
    errorCode = o.errorCode();
  }
}
