package com.netwatch.backend.websocket;

import java.time.LocalDateTime;

public record DeviceMetricMessage(
        Long deviceId,
        String deviceName,
        boolean reachable,
        Long latencyMs,
        double packetLossPercent,
        LocalDateTime collectedAt
) {
}