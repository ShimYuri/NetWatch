package com.netwatch.backend.event;

import com.netwatch.backend.device.Device;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
public class MonitoringEventService {

    private final MonitoringEventRepository monitoringEventRepository;

    public MonitoringEventService(
            MonitoringEventRepository monitoringEventRepository
    ) {
        this.monitoringEventRepository = monitoringEventRepository;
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

        monitoringEventRepository.save(deviceDownEvent);
    }

    @Transactional
    public void recordDeviceRecovery(Device monitoringDevice) {

        monitoringEventRepository
                .findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
                        monitoringDevice,
                        EventType.DEVICE_DOWN,
                        MonitoringEventStatus.ACTIVE
                )
                .ifPresent(activeDeviceDownEvent ->
                        activeDeviceDownEvent.recover(
                                LocalDateTime.now()
                        )
                );
    }
}