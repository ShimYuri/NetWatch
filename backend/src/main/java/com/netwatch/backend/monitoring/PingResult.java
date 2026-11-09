package com.netwatch.backend.monitoring;

// 수집기 오류는 ICMP 무응답과 별도 값으로 전달한다.
public record PingResult(boolean reachable, Long latencyMs, String collectionError) {
    public PingResult(boolean reachable, Long latencyMs) { this(reachable, latencyMs, null); }
    public static PingResult error(String code) { return new PingResult(false, null, code); }
}
