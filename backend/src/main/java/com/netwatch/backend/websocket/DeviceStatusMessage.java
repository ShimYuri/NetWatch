package com.netwatch.backend.websocket;

import com.netwatch.backend.device.DeviceStatus;

import java.time.LocalDateTime;

public record DeviceStatusMessage(
        Long deviceId,
        String deviceName,
        DeviceStatus status,
        boolean reachable,
        Long latencyMs,
        Double packetLossPercent,
        LocalDateTime statusChangedAt,
        com.netwatch.backend.device.CollectionMode dataSource
) {
}