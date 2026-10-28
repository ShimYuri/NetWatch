package com.netwatch.backend.event;

import com.netwatch.backend.device.Device;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface MonitoringEventRepository
        extends JpaRepository<MonitoringEvent, Long> {

    Optional<MonitoringEvent>
    findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
            Device device,
            EventType eventType,
            MonitoringEventStatus eventStatus
    );
}