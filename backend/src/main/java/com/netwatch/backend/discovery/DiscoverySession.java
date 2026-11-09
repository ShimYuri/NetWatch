package com.netwatch.backend.discovery;

import com.netwatch.backend.discovery.DiscoveryModels.*;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
    name = "discovery_sessions",
    indexes = @Index(name = "idx_discovery_deadline", columnList = "state,deadlineAt"))
public class DiscoverySession {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  Long id;

  @Version long version;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20)
  Mode mode;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 30)
  State state = State.RUNNING;

  @Column(nullable = false)
  Instant startedAt;

  Instant completedAt;
  Instant approvedAt;

  @Column(nullable = false)
  Instant deadlineAt;

  int interfaceIndex;

  @Column(length = 300)
  String interfaceName;

  @Column(length = 15)
  String localIp;

  @Column(length = 15)
  String gateway;

  @Column(length = 20)
  String passiveCidr;

  @Column(length = 20)
  String activeCidr;

  @Column(length = 64, nullable = false)
  String fingerprint;

  int concurrency;
  int requestsPerSecond;
  int probeTimeoutMs;
  int totalCount;
  int processedCount;
  int resultCount;

  @Column(length = 1200, nullable = false)
  String message = "탐색을 준비하고 있습니다.";

  protected DiscoverySession() {}

  DiscoverySession(Mode mode, DiscoveryScope scope, DiscoveryProperties config) {
    this.mode = mode;
    startedAt = Instant.now();
    deadlineAt = startedAt.plusMillis(config.getTotalTimeoutMs());
    approvedAt = mode == Mode.ACTIVE ? startedAt : null;
    interfaceIndex = scope.network().interfaceIndex();
    interfaceName = scope.network().interfaceName();
    localIp = scope.network().ipv4();
    gateway = scope.network().gateway();
    passiveCidr = scope.passiveCidr();
    activeCidr = scope.activeCidr();
    fingerprint = scope.fingerprint();
    concurrency = config.getConcurrency();
    requestsPerSecond = config.getRequestsPerSecond();
    probeTimeoutMs = config.getProbeTimeoutMs();
    totalCount = mode == Mode.ACTIVE ? scope.targetCount() : 0;
  }

  boolean running() {
    return state == State.RUNNING || state == State.CANCELLING;
  }
}
