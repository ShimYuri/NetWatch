package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.CollectionMode;
import java.time.LocalDateTime;

public record MonitoringSample(boolean reachable, Long latencyMs, Double packetLossPercent,
        Double cpuPercent, Double memoryPercent, Double networkInMbps, Double networkOutMbps,
        CollectionMode dataSource, LocalDateTime collectedAt, String collectionError) {
    public MonitoringSample(boolean reachable, Long latencyMs, Double packetLossPercent,
            Double cpuPercent, Double memoryPercent, Double networkInMbps, Double networkOutMbps,
            CollectionMode source, LocalDateTime time) {
        this(reachable, latencyMs, packetLossPercent, cpuPercent, memoryPercent, networkInMbps, networkOutMbps, source, time, null);
    }
}
