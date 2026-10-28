package com.netwatch.backend.monitoring;

public record PingResult(
        boolean reachable,
        Long latencyMs
) {
}