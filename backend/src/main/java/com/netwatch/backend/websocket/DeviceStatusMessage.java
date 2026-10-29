package com.netwatch.backend.websocket;

import com.netwatch.backend.device.DeviceStatus;

import java.time.LocalDateTime;

public record DeviceStatusMessage(
        Long deviceId,
        String deviceName,
        DeviceStatus status,
        boolean reachable,
        Long latencyMs,
        double packetLossPercent,
        LocalDateTime statusChangedAt
) {
}