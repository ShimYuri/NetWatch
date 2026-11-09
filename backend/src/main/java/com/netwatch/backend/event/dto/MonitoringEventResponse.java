package com.netwatch.backend.event.dto;

import com.netwatch.backend.event.EventSeverity;
import com.netwatch.backend.event.EventType;
import com.netwatch.backend.event.MonitoringEvent;
import com.netwatch.backend.event.MonitoringEventStatus;

import java.time.LocalDateTime;
import com.netwatch.backend.device.CollectionMode;

// REST API에서 프론트엔드로 전달할 이벤트 응답 DTO
public record MonitoringEventResponse(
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

    // JPA Entity를 API 응답 형태로 변환한다.
    // Entity 자체를 Controller에서 직접 반환하지 않기 위해 DTO를 사용한다.
    public static MonitoringEventResponse from(
            MonitoringEvent monitoringEvent
    ) {
        return new MonitoringEventResponse(
                monitoringEvent.getId(),
                monitoringEvent.getDevice().getId(),
                monitoringEvent.getDevice().getName(),
                monitoringEvent.getEventType(),
                monitoringEvent.getSeverity(),
                monitoringEvent.getEventStatus(),
                monitoringEvent.getMessage(),
                monitoringEvent.getStartedAt(),
                monitoringEvent.getRecoveredAt(),
                monitoringEvent.getDurationSeconds(),
                monitoringEvent.getDataSource()
        );
    }
}