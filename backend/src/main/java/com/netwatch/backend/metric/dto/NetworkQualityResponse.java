package com.netwatch.backend.metric.dto;
import java.time.LocalDateTime;

public record NetworkQualityResponse(long deviceId, int minutes, long attempts, long sampleCount,
        long successCount, long failureCount, long collectionErrorCount, Double availabilityPercent,
        Double packetLossPercent, Double averageLatencyMs, Long minLatencyMs, Long maxLatencyMs,
        LocalDateTime firstMeasuredAt, LocalDateTime lastMeasuredAt, LocalDateTime windowStart, LocalDateTime windowEnd) {}
