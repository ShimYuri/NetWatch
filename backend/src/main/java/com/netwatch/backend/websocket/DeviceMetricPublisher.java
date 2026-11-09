package com.netwatch.backend.websocket;
import com.netwatch.backend.device.Device;
import com.netwatch.backend.metric.dto.DeviceMetricResponse;
import com.netwatch.backend.monitoring.MonitoringSample;
import org.springframework.stereotype.Component;

@Component
public class DeviceMetricPublisher {
    private final CommittedMessagePublisher publisher;
    public DeviceMetricPublisher(CommittedMessagePublisher publisher) { this.publisher = publisher; }
    public void publishDeviceMetric(Device device, MonitoringSample sample) {
        publisher.send("/topic/metrics", DeviceMetricResponse.from(device, sample));
    }
}
