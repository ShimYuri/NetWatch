package com.netwatch.backend.connected;

import com.netwatch.backend.connected.ConnectedModels.Connection;
import com.netwatch.backend.device.DeviceType;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name="connected_candidates", indexes={
    @Index(name="idx_connected_network_seen", columnList="networkKey,lastSeenAt"),
    @Index(name="idx_connected_ip_mac", columnList="networkKey,ipAddress,macAddress")})
public class ConnectedCandidate {
  @Id @GeneratedValue(strategy=GenerationType.IDENTITY) Long id;
  @Version long version;
  @Transient long discoveryCount;
  @Column(nullable=false, unique=true, length=64) String identityKey;
  @Column(nullable=false, length=64) String networkKey;
  @Column(nullable=false, length=20) String networkCidr;
  @Column(nullable=false, length=15) String ipAddress;
  @Column(length=17) String macAddress;
  @Column(length=100) String userName;
  @Column(length=100) String observedName;
  @Enumerated(EnumType.STRING) DeviceType userType=DeviceType.UNKNOWN;
  @Enumerated(EnumType.STRING) Connection connectionType=Connection.UNKNOWN;
  @Column(length=1000) String notes="";
  boolean confirmed;
  boolean local;
  @Column(nullable=false) Instant firstSeenAt;
  @Column(nullable=false) Instant lastSeenAt;
  Instant lastRespondedAt;
  Instant lastCheckedAt;
  @Enumerated(EnumType.STRING) ResponseStatus pingStatus;
  @Enumerated(EnumType.STRING) Method lastMethod;
  @Column(length=30) String neighborState;
  protected ConnectedCandidate() {}
}
