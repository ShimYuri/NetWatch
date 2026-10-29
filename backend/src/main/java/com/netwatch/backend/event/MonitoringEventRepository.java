package com.netwatch.backend.event;

import com.netwatch.backend.device.Device;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MonitoringEventRepository
        extends JpaRepository<MonitoringEvent, Long> {

    // 특정 장비의 현재 진행 중인 DEVICE_DOWN 이벤트를 찾는다.
    Optional<MonitoringEvent>
    findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
            Device device,
            EventType eventType,
            MonitoringEventStatus eventStatus
    );

    // 대시보드에서 사용할 최근 이벤트 20개를 조회한다.
    List<MonitoringEvent> findTop20ByOrderByStartedAtDesc();
}