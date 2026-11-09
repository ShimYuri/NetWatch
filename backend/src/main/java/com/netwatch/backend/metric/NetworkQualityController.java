package com.netwatch.backend.metric;
import com.netwatch.backend.metric.dto.NetworkQualityResponse;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/devices/{deviceId}/quality")
public class NetworkQualityController {
    private final NetworkQualityService service;
    public NetworkQualityController(NetworkQualityService service) { this.service=service; }
    @GetMapping public NetworkQualityResponse quality(@PathVariable Long deviceId, @RequestParam(defaultValue="15") int minutes) {
        return service.getQuality(deviceId,minutes);
    }
}
