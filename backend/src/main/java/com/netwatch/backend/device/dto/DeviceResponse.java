package com.netwatch.backend.device.dto;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.CollectionMode;
import com.netwatch.backend.device.SimulationScenario;
import com.netwatch.backend.device.DeviceStatus;
import com.netwatch.backend.device.DeviceType;

import java.time.LocalDateTime;

public record DeviceResponse(
        Long id,
        String name,
        DeviceType type,
        String ipAddress,
        String hostname,
        boolean snmpEnabled,
        DeviceStatus status,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        CollectionMode collectionMode,
        SimulationScenario simulationScenario,
        LocalDateTime lastRespondedAt,
        LocalDateTime monitoringStartedAt,
        String localBinding, String dataSource, LocalDateTime lastObservedAt, int consecutiveFailures
) {

    public static DeviceResponse from(Device device) {
        return new DeviceResponse(
                device.getId(),
                device.getName(),
                device.getType(),
                device.getIpAddress(),
                device.getHostname(),
                device.isSnmpEnabled(),
                device.getStatus(),
                device.getCreatedAt(),
                device.getUpdatedAt(),
                device.getCollectionMode(),
                device.getSimulationScenario(),
                device.getLastRespondedAt(),
                device.getMonitoringStartedAt(), device.getLocalBinding(), device.getCollectionMode()==CollectionMode.SIMULATION?"SIMULATION":"REAL", device.getLastObservedAt(), device.getConsecutiveFailures()
        );
    }
}