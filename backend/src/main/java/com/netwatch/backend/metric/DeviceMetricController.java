package com.netwatch.backend.metric;

import com.netwatch.backend.metric.dto.DeviceMetricResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/devices/{deviceId}/metrics")
public class DeviceMetricController {

    private final DeviceMetricService deviceMetricService;

    public DeviceMetricController(
            DeviceMetricService deviceMetricService
    ) {
        this.deviceMetricService = deviceMetricService;
    }

    @GetMapping
    public List<DeviceMetricResponse> getRecentMetrics(
            @PathVariable Long deviceId
    ) {

        // 특정 장비의 최근 Metric 이력을 반환한다.
        return deviceMetricService
                .getRecentMetrics(deviceId);
    }
}