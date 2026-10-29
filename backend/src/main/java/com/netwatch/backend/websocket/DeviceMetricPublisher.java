package com.netwatch.backend.websocket;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.monitoring.PingResult;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
public class DeviceMetricPublisher {

    private final SimpMessagingTemplate messagingTemplate;

    public DeviceMetricPublisher(
            SimpMessagingTemplate messagingTemplate
    ) {
        this.messagingTemplate = messagingTemplate;
    }

    public void publishDeviceMetric(
            Device monitoringDevice,
            PingResult pingResult,
            double packetLossPercent
    ) {

        DeviceMetricMessage deviceMetricMessage =
                new DeviceMetricMessage(
                        monitoringDevice.getId(),
                        monitoringDevice.getName(),
                        pingResult.reachable(),
                        pingResult.latencyMs(),
                        packetLossPercent,
                        LocalDateTime.now()
                );

        messagingTemplate.convertAndSend(
                "/topic/metrics",
                deviceMetricMessage
        );
    }
}