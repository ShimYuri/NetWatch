package com.netwatch.backend.connected;

import com.netwatch.backend.discovery.DiscoveryModels.*;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name="connected_observations", indexes={
    @Index(name="idx_connected_history", columnList="candidate_id,observedAt"),
    @Index(name="idx_connected_session_ip", columnList="sessionId,ipAddress")})
public class ConnectedObservation {
  @Id @GeneratedValue(strategy=GenerationType.IDENTITY) Long id;
  // Discovery 원본 ID로 재가져오기와 중복 메시지를 멱등 처리한다. 원본 삭제와 이력을 결합하지 않는다.
  @Column(unique=true) Long sourceObservationId;
  @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="candidate_id", nullable=false) ConnectedCandidate candidate;
  Long sessionId;
  @Column(length=30) @org.hibernate.annotations.ColumnDefault("'DISCOVERY'") String source="DISCOVERY";
  @org.hibernate.annotations.ColumnDefault("1") Long occurrences=1L;
  Instant lastObservedAt;
  @Column(length=15) String ipAddress;
  @Column(length=17) String macAddress;
  @Enumerated(EnumType.STRING) Method method;
  @Enumerated(EnumType.STRING) ResponseStatus responseStatus;
  @Column(length=30) String neighborState;
  Instant observedAt;
  Long latencyMs;
  @Column(length=80) String errorCode;
  protected ConnectedObservation() {}
  ConnectedModels.Evidence response() {
    return new ConnectedModels.Evidence(id, sessionId, ipAddress, macAddress, method,
        responseStatus, neighborState, observedAt, latencyMs, errorCode, source,
        lastObservedAt==null ? observedAt : lastObservedAt, occurrences==null ? 1L : occurrences);
  }
}
