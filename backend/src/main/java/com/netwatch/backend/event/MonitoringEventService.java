package com.netwatch.backend.event;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.websocket.MonitoringEventPublisher;
import com.netwatch.backend.event.dto.MonitoringEventResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.List;
import java.time.LocalDateTime;

@Service
public class MonitoringEventService {

    private final MonitoringEventRepository monitoringEventRepository;
    private final MonitoringEventPublisher monitoringEventPublisher;

    public MonitoringEventService(
            MonitoringEventRepository monitoringEventRepository,
            MonitoringEventPublisher monitoringEventPublisher
    ) {
        this.monitoringEventRepository = monitoringEventRepository;
        this.monitoringEventPublisher = monitoringEventPublisher;
    }

    @Transactional
    public void recordDeviceDown(Device monitoringDevice) {

        boolean activeDeviceDownEventExists =
                monitoringEventRepository
                        .findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
                                monitoringDevice,
                                EventType.DEVICE_DOWN,
                                MonitoringEventStatus.ACTIVE
                        )
                        .isPresent();

        if (activeDeviceDownEventExists) {
            return;
        }

        MonitoringEvent deviceDownEvent =
                new MonitoringEvent(
                        monitoringDevice,
                        EventType.DEVICE_DOWN,
                        EventSeverity.CRITICAL,
                        monitoringDevice.getName()
                                + " 장비에 연결할 수 없습니다."
                );

        // 저장 후 생성된 ID까지 포함한 Entity를 받는다.
        MonitoringEvent savedDeviceDownEvent =
                monitoringEventRepository.save(deviceDownEvent);

        // 장애 발생 사실을 WebSocket으로 전달한다.
        monitoringEventPublisher.publishMonitoringEvent(
                savedDeviceDownEvent
        );
    }

    @Transactional
    public void recordDeviceRecovery(Device monitoringDevice) {

        monitoringEventRepository
                .findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
                        monitoringDevice,
                        EventType.DEVICE_DOWN,
                        MonitoringEventStatus.ACTIVE
                )
                .ifPresent(activeDeviceDownEvent -> {

                    // 기존 ACTIVE 장애 이벤트를 RECOVERED 상태로 변경
                    activeDeviceDownEvent.recover(
                            LocalDateTime.now()
                    );

                    // 변경된 동일 이벤트를 다시 전송한다.
                    // 프론트에서는 eventId를 기준으로 기존 항목을 갱신할 수 있다.
                    monitoringEventPublisher.publishMonitoringEvent(
                            activeDeviceDownEvent
                    );
                });
    }

    @Transactional(readOnly = true)
    public List<MonitoringEventResponse> getRecentEvents() {

        // 최근 이벤트를 DB에서 조회한다.
        // 이후 Entity 목록을 REST 응답 DTO 목록으로 변환한다.
        return monitoringEventRepository
                .findTop20ByOrderByStartedAtDesc()
                .stream()
                .map(MonitoringEventResponse::from)
                .toList();
    }
    @Transactional(readOnly = true)
    public List<MonitoringEventResponse> getRecentEventsByDevice(
            Long deviceId
    ) {

        // 특정 장비에서 발생한 최근 이벤트만 조회한다.
        return monitoringEventRepository
                .findTop20ByDevice_IdOrderByStartedAtDesc(
                        deviceId
                )
                .stream()
                // JPA Entity를 REST 응답 DTO로 변환한다.
                .map(MonitoringEventResponse::from)
                .toList();
    }
}