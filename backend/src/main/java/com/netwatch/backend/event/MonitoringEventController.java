package com.netwatch.backend.event;

import com.netwatch.backend.event.dto.MonitoringEventResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/events")
public class MonitoringEventController {

    private final MonitoringEventService monitoringEventService;

    public MonitoringEventController(
            MonitoringEventService monitoringEventService
    ) {
        this.monitoringEventService = monitoringEventService;
    }

    @GetMapping
    public List<MonitoringEventResponse> getRecentEvents() {

        // 페이지 최초 진입 시 사용할 최근 장애 이력을 반환한다.
        return monitoringEventService.getRecentEvents();
    }
}