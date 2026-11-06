package com.netwatch.backend.event;

import com.netwatch.backend.device.Device;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MonitoringEventRepository
        extends JpaRepository<MonitoringEvent, Long> {

    // 특정 장비의 현재 진행 중인 장애 이벤트를 찾는다.
    Optional<MonitoringEvent>
    findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
            Device device,
            EventType eventType,
            MonitoringEventStatus eventStatus
    );

    // 전체 장비에서 발생한 최근 이벤트 20개를 최신순으로 조회한다.
    List<MonitoringEvent>
    findTop20ByOrderByStartedAtDesc();

    // 특정 장비에서 발생한 최근 이벤트 20개를 최신순으로 조회한다.
    // DeviceMetric.device.id처럼 MonitoringEvent.device.id를 기준으로 검색한다.
    List<MonitoringEvent>
    findTop20ByDevice_IdOrderByStartedAtDesc(
            Long deviceId
    );
}