package com.netwatch.backend.metric.dto;

import com.netwatch.backend.metric.DeviceMetric;
import com.netwatch.backend.device.CollectionMode;
import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceStatus;
import com.netwatch.backend.monitoring.MonitoringSample;
import java.time.LocalDateTime;

public record DeviceMetricResponse(Long deviceId, String deviceName, boolean reachable, Long latencyMs,
        Double packetLossPercent, LocalDateTime collectedAt, Double cpuPercent, Double memoryPercent,
        Double networkInMbps, Double networkOutMbps, CollectionMode dataSource,
        String collectionError, DeviceStatus deviceStatus, LocalDateTime lastRespondedAt, Integer consecutiveFailures, String observationDetails, Long collectionGapSeconds) {
    public static DeviceMetricResponse from(DeviceMetric m) {
        return new DeviceMetricResponse(m.getDevice().getId(), m.getDevice().getName(), m.isReachable(),
                m.getLatencyMs(), m.getPacketLossPercent(), m.getCollectedAt(), m.getCpuPercent(),
                m.getMemoryPercent(), m.getNetworkInMbps(), m.getNetworkOutMbps(), m.getDataSource(), m.getCollectionError(), null, m.getDevice().getLastRespondedAt(),m.getConsecutiveFailures(),m.getObservationDetails(),m.getCollectionGapSeconds());
    }
    public static DeviceMetricResponse from(Device d, MonitoringSample s) {
        return new DeviceMetricResponse(d.getId(), d.getName(), s.reachable(), s.latencyMs(),
                s.packetLossPercent(), s.collectedAt(), s.cpuPercent(), s.memoryPercent(),
                s.networkInMbps(), s.networkOutMbps(), s.dataSource(), s.collectionError(), d.getStatus(), d.getLastRespondedAt(),d.getConsecutiveFailures(),s.observationDetails(),s.collectionGapSeconds());
    }
}
