package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceStatus;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DeviceStatusEvaluatorTest {

    private final DeviceStatusEvaluator deviceStatusEvaluator =
            new DeviceStatusEvaluator();

    @Test
    void shouldChangeOnlineDeviceToOfflineAfterThreeConsecutiveFailures() {

        Device monitoringDevice = createMonitoringDevice(
                1L,
                DeviceStatus.ONLINE
        );

        PingResult failedPingResult =
                new PingResult(false, null);

        PacketLossResult packetLossResult =
                new PacketLossResult(100.0, 10);

        DeviceStatus firstEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        failedPingResult,
                        packetLossResult
                );

        DeviceStatus secondEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        failedPingResult,
                        packetLossResult
                );

        DeviceStatus thirdEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        failedPingResult,
                        packetLossResult
                );

        assertEquals(
                DeviceStatus.ONLINE,
                firstEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.ONLINE,
                secondEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.OFFLINE,
                thirdEvaluatedStatus
        );
    }

    @Test
    void shouldRecoverOfflineDeviceAfterTwoConsecutiveSuccesses() {

        Device monitoringDevice = createMonitoringDevice(
                2L,
                DeviceStatus.OFFLINE
        );

        PingResult successfulPingResult =
                new PingResult(true, 10L);

        PacketLossResult packetLossResult =
                new PacketLossResult(0.0, 10);

        DeviceStatus firstEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        successfulPingResult,
                        packetLossResult
                );

        DeviceStatus secondEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        successfulPingResult,
                        packetLossResult
                );

        assertEquals(
                DeviceStatus.OFFLINE,
                firstEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.ONLINE,
                secondEvaluatedStatus
        );
    }

    @Test
    void shouldChangeOnlineDeviceToWarningAfterThreeHighLatencyResults() {

        Device monitoringDevice = createMonitoringDevice(
                3L,
                DeviceStatus.ONLINE
        );

        PingResult highLatencyPingResult =
                new PingResult(true, 150L);

        PacketLossResult packetLossResult =
                new PacketLossResult(0.0, 10);

        DeviceStatus firstEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        highLatencyPingResult,
                        packetLossResult
                );

        DeviceStatus secondEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        highLatencyPingResult,
                        packetLossResult
                );

        DeviceStatus thirdEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        highLatencyPingResult,
                        packetLossResult
                );

        assertEquals(
                DeviceStatus.ONLINE,
                firstEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.ONLINE,
                secondEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.WARNING,
                thirdEvaluatedStatus
        );
    }

    @Test
    void shouldChangeOnlineDeviceToCriticalAfterThreeCriticalLatencyResults() {

        Device monitoringDevice = createMonitoringDevice(
                4L,
                DeviceStatus.ONLINE
        );

        PingResult criticalLatencyPingResult =
                new PingResult(true, 250L);

        PacketLossResult packetLossResult =
                new PacketLossResult(0.0, 10);

        DeviceStatus firstEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        criticalLatencyPingResult,
                        packetLossResult
                );

        DeviceStatus secondEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        criticalLatencyPingResult,
                        packetLossResult
                );

        DeviceStatus thirdEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        criticalLatencyPingResult,
                        packetLossResult
                );

        assertEquals(
                DeviceStatus.ONLINE,
                firstEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.ONLINE,
                secondEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.CRITICAL,
                thirdEvaluatedStatus
        );
    }

    @Test
    void shouldIgnorePacketLossUntilEnoughSamplesAreCollected() {

        Device monitoringDevice = createMonitoringDevice(
                5L,
                DeviceStatus.ONLINE
        );

        PingResult successfulPingResult =
                new PingResult(true, 10L);

        PacketLossResult insufficientPacketLossResult =
                new PacketLossResult(
                        50.0,
                        5
                );

        DeviceStatus evaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        successfulPingResult,
                        insufficientPacketLossResult
                );

        assertEquals(
                DeviceStatus.ONLINE,
                evaluatedStatus
        );
    }

    @Test
    void shouldRecoverWarningDeviceAfterTwoHealthyResults() {

        Device monitoringDevice = createMonitoringDevice(
                6L,
                DeviceStatus.WARNING
        );

        PingResult healthyPingResult =
                new PingResult(true, 20L);

        PacketLossResult healthyPacketLossResult =
                new PacketLossResult(0.0, 10);

        DeviceStatus firstEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        healthyPingResult,
                        healthyPacketLossResult
                );

        DeviceStatus secondEvaluatedStatus =
                deviceStatusEvaluator.evaluateStatus(
                        monitoringDevice,
                        healthyPingResult,
                        healthyPacketLossResult
                );

        assertEquals(
                DeviceStatus.WARNING,
                firstEvaluatedStatus
        );

        assertEquals(
                DeviceStatus.ONLINE,
                secondEvaluatedStatus
        );
    }

    private Device createMonitoringDevice(
            Long deviceId,
            DeviceStatus deviceStatus
    ) {

        Device monitoringDevice =
                mock(Device.class);

        when(monitoringDevice.getId())
                .thenReturn(deviceId);

        when(monitoringDevice.getStatus())
                .thenReturn(deviceStatus);

        return monitoringDevice;
    }
}