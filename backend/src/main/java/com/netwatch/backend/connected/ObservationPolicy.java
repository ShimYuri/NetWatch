package com.netwatch.backend.connected;

import jakarta.persistence.*;
import java.time.Instant;

@Entity @Table(name="connected_observation_policy")
public class ObservationPolicy {
  @Id Long id=1L;
  boolean enabled;
  // 기존 행의 NULL은 서버 기본 주기로 해석하며 과거 관측은 수정하지 않는다.
  Integer intervalSeconds;
  @Column(length=64) String fingerprint;
  @Column(length=40) String grantId;
  @Column(length=20) String cidr;
  Instant approvedAt;
  Instant lastAttemptAt;
  Instant lastSuccessAt;
  @Column(length=80) String lastError;
  protected ObservationPolicy() {}
}
