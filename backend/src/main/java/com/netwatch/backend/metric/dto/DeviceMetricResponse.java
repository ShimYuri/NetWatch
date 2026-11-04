package com.netwatch.backend.metric.dto;
import com.netwatch.backend.metric.DeviceMetric;

import java.time.LocalDateTime;

public record DeviceMetricResponse(
        Long deviceId,
        String deviceName,
        boolean reachable,
        Long latencyMs,
        Double packetLossPercent,
        LocalDateTime collectedAt
) {

    public static DeviceMetricResponse from(
            DeviceMetric deviceMetric
    ) {
        return new DeviceMetricResponse(
                deviceMetric.getDevice().getId(),
                deviceMetric.getDevice().getName(),
                deviceMetric.isReachable(),
                deviceMetric.getLatencyMs(),
                deviceMetric.getPacketLossPercent(),
                deviceMetric.getCollectedAt()
        );
    }
}