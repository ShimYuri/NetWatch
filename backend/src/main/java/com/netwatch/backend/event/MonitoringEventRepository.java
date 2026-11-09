package com.netwatch.backend.event;
import com.netwatch.backend.device.Device;
import org.springframework.data.jpa.repository.*;
import java.util.*;

public interface MonitoringEventRepository extends JpaRepository<MonitoringEvent, Long>, JpaSpecificationExecutor<MonitoringEvent> {
    Optional<MonitoringEvent> findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
            Device device, EventType type, MonitoringEventStatus status);
    List<MonitoringEvent> findByDeviceAndEventStatus(Device device, MonitoringEventStatus status);
}
