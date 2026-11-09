package com.netwatch.backend.metric;
import com.netwatch.backend.metric.dto.DeviceMetricResponse;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/metrics/latest")
public class LatestMetricController {
    private final DeviceMetricService service;
    public LatestMetricController(DeviceMetricService service) { this.service = service; }
    @GetMapping public List<DeviceMetricResponse> getLatest() { return service.getLatestMetrics(); }
}
