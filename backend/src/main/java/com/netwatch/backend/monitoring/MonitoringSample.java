package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.CollectionMode;
import java.time.LocalDateTime;

// 한 번의 수집 시각을 DB와 WebSocket이 공유하여 이력 중복 병합을 방지한다.
public record MonitoringSample(boolean reachable, Long latencyMs, double packetLossPercent,
        Double cpuPercent, Double memoryPercent, Double networkInMbps, Double networkOutMbps,
        CollectionMode dataSource, LocalDateTime collectedAt) {}
