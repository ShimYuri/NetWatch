package com.netwatch.backend.websocket;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.monitoring.PingResult;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
public class DeviceStatusPublisher {

    private final CommittedMessagePublisher messagingTemplate;

    public DeviceStatusPublisher(
            CommittedMessagePublisher messagingTemplate
    ) {
        this.messagingTemplate = messagingTemplate;
    }

    public void publishDeviceStatusChange(
            Device monitoringDevice,
            PingResult pingResult,
            Double packetLossPercent
    ) {

        DeviceStatusMessage deviceStatusMessage =
                new DeviceStatusMessage(
                        monitoringDevice.getId(),
                        monitoringDevice.getName(),
                        monitoringDevice.getStatus(),
                        pingResult.reachable(),
                        pingResult.latencyMs(),
                        packetLossPercent,
                        LocalDateTime.now(), monitoringDevice.getCollectionMode()
                );

        messagingTemplate.send(
                "/topic/devices",
                deviceStatusMessage
        );
    }
}