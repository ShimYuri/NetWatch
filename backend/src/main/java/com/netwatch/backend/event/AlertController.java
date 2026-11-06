package com.netwatch.backend.event;
import com.netwatch.backend.event.dto.MonitoringEventResponse;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/alerts")
public class AlertController {
    private final MonitoringEventService service;
    public AlertController(MonitoringEventService service) { this.service = service; }
    @GetMapping
    public List<MonitoringEventResponse> getAlerts(@RequestParam(required = false) Long deviceId,
            @RequestParam(required = false) EventSeverity severity,
            @RequestParam(required = false) MonitoringEventStatus status) {
        return service.query(deviceId, severity, status, true);
    }
}
