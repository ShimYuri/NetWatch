package com.netwatch.backend.connected;

import com.netwatch.backend.discovery.DiscoveryScope;
import java.time.Instant;
import java.util.Objects;

public record ObservationPolicyView(boolean enabled, boolean eligible, boolean scopeAllowed,
    String status, String currentFingerprint, String currentCidr, String approvedCidr,
    long intervalSeconds, Instant approvedAt, Instant lastAttemptAt, Instant lastSuccessAt, String lastError) {
  public static boolean allowed(DiscoveryScope scope) {
    // 넓은 건물망까지 자동 수집하지 않도록 /24보다 넓은 실제 인터페이스는 자동 대상에서 제외한다.
    return scope.passiveAllowed() && scope.network().prefixLength()!=null && scope.network().prefixLength()>=24;
  }
  static long intervalSeconds(ObservationPolicy p, ObservationProperties properties) {
    return p==null || p.intervalSeconds==null ? properties.getIntervalMs()/1000 : p.intervalSeconds;
  }
  static ObservationPolicyView from(ObservationPolicy p, DiscoveryScope scope, ObservationProperties properties) {
    boolean enabled=p!=null && p.enabled;
    boolean eligible=enabled && allowed(scope) && Objects.equals(p.fingerprint,scope.fingerprint());
    return new ObservationPolicyView(enabled,eligible,allowed(scope),!enabled ? "NOT_APPROVED" : !eligible ? "SUSPENDED" : p.lastError!=null ? "ERROR" : "READY",
        scope.fingerprint(),scope.passiveCidr(),p==null?null:p.cidr,intervalSeconds(p,properties),
        p==null?null:p.approvedAt,p==null?null:p.lastAttemptAt,p==null?null:p.lastSuccessAt,p==null?null:p.lastError);
  }
}
