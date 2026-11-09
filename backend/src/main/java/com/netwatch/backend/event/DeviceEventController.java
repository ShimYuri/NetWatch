package com.netwatch.backend.event;

import com.netwatch.backend.event.dto.MonitoringEventResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/devices/{deviceId}/events")
public class DeviceEventController {

    private final MonitoringEventService monitoringEventService;

    public DeviceEventController(
            MonitoringEventService monitoringEventService
    ) {
        this.monitoringEventService = monitoringEventService;
    }

    @GetMapping
    public List<MonitoringEventResponse> getDeviceEvents(
            @PathVariable Long deviceId
    ) {

        // URL의 deviceId를 기준으로
        // 해당 장비의 최근 장애/복구 이력을 반환한다.
        return monitoringEventService
                .getRecentEventsByDevice(deviceId);
    }
}