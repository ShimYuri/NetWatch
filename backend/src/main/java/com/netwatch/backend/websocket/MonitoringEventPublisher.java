package com.netwatch.backend.websocket;

import com.netwatch.backend.event.MonitoringEvent;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

@Component
public class MonitoringEventPublisher {

    private final CommittedMessagePublisher messagingTemplate;

    public MonitoringEventPublisher(
            CommittedMessagePublisher messagingTemplate
    ) {
        this.messagingTemplate = messagingTemplate;
    }

    public void publishMonitoringEvent(
            MonitoringEvent monitoringEvent
    ) {

        // JPA Entity를 그대로 보내지 않고
        // WebSocket 전용 DTO로 변환해서 프론트엔드에 전달한다.
        MonitoringEventMessage monitoringEventMessage =
                new MonitoringEventMessage(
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

        // /topic/events를 구독 중인 모든 클라이언트에게 전송
        messagingTemplate.send(
                "/topic/events",
                monitoringEventMessage
        );
    }
}