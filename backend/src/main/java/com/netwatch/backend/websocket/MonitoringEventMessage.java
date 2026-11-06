package com.netwatch.backend.websocket;

import com.netwatch.backend.event.EventSeverity;
import com.netwatch.backend.event.EventType;
import com.netwatch.backend.event.MonitoringEventStatus;

import java.time.LocalDateTime;
import com.netwatch.backend.device.CollectionMode;

// 프론트엔드로 전달할 장애/복구 이벤트 메시지 형식
public record MonitoringEventMessage(
        Long eventId,
        Long deviceId,
        String deviceName,
        EventType eventType,
        EventSeverity severity,
        MonitoringEventStatus eventStatus,
        String message,
        LocalDateTime startedAt,
        LocalDateTime recoveredAt,
        Long durationSeconds,
        CollectionMode dataSource
) {
}