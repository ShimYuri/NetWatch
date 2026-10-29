package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceStatus;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class DeviceStatusEvaluator {

    private static final int OFFLINE_FAILURE_THRESHOLD = 3;
    private static final int RECOVERY_SUCCESS_THRESHOLD = 2;

    private static final int PERFORMANCE_ISSUE_THRESHOLD = 3;
    private static final int PERFORMANCE_RECOVERY_THRESHOLD = 2;

    private static final long WARNING_LATENCY_THRESHOLD_MS = 100;
    private static final long CRITICAL_LATENCY_THRESHOLD_MS = 200;

    private static final double WARNING_PACKET_LOSS_THRESHOLD_PERCENT = 1.0;
    private static final double CRITICAL_PACKET_LOSS_THRESHOLD_PERCENT = 5.0;

    private final Map<Long, DeviceMonitoringState> monitoringStates =
            new ConcurrentHashMap<>();

    public DeviceStatus evaluateStatus(
            Device monitoringDevice,
            PingResult pingResult,
            PacketLossResult packetLossResult
    ) {

        DeviceMonitoringState monitoringState =
                monitoringStates.computeIfAbsent(
                        monitoringDevice.getId(),
                        deviceId -> new DeviceMonitoringState()
                );

        DeviceStatus currentStatus =
                monitoringDevice.getStatus();

        if (!pingResult.reachable()) {
            return evaluateUnreachableStatus(
                    currentStatus,
                    monitoringState
            );
        }

        return evaluateReachableStatus(
                currentStatus,
                monitoringState,
                pingResult,
                packetLossResult
        );
    }

    private DeviceStatus evaluateUnreachableStatus(
            DeviceStatus currentStatus,
            DeviceMonitoringState monitoringState
    ) {

        monitoringState.resetConsecutiveSuccessCount();
        monitoringState.resetConsecutivePerformanceIssueCount();
        monitoringState.resetConsecutiveHealthyPerformanceCount();

        int consecutiveFailureCount =
                monitoringState.increaseConsecutiveFailureCount();

        if (
                consecutiveFailureCount
                        >= OFFLINE_FAILURE_THRESHOLD
        ) {
            return DeviceStatus.OFFLINE;
        }

        return currentStatus;
    }

    private DeviceStatus evaluateReachableStatus(
            DeviceStatus currentStatus,
            DeviceMonitoringState monitoringState,
            PingResult pingResult,
            PacketLossResult packetLossResult
    ) {

        monitoringState.resetConsecutiveFailureCount();

        DeviceStatus availabilityStatus = currentStatus;

        if (currentStatus == DeviceStatus.OFFLINE) {

            int consecutiveSuccessCount =
                    monitoringState.increaseConsecutiveSuccessCount();

            if (
                    consecutiveSuccessCount
                            < RECOVERY_SUCCESS_THRESHOLD
            ) {
                return DeviceStatus.OFFLINE;
            }

            monitoringState.resetConsecutiveSuccessCount();

            availabilityStatus = DeviceStatus.ONLINE;

        } else {

            monitoringState.resetConsecutiveSuccessCount();

            if (currentStatus == DeviceStatus.UNKNOWN) {
                availabilityStatus = DeviceStatus.ONLINE;
            }
        }

        DeviceStatus performanceStatus =
                determinePerformanceStatus(
                        pingResult,
                        packetLossResult
                );

        return evaluatePerformanceStatus(
                availabilityStatus,
                performanceStatus,
                monitoringState
        );
    }

    private DeviceStatus determinePerformanceStatus(
            PingResult pingResult,
            PacketLossResult packetLossResult
    ) {

        boolean criticalLatency =
                pingResult.latencyMs() != null
                        && pingResult.latencyMs()
                        >= CRITICAL_LATENCY_THRESHOLD_MS;

        boolean criticalPacketLoss =
                packetLossResult.hasEnoughSamples()
                        && packetLossResult.packetLossPercent()
                        >= CRITICAL_PACKET_LOSS_THRESHOLD_PERCENT;

        if (criticalLatency || criticalPacketLoss) {
            return DeviceStatus.CRITICAL;
        }

        boolean warningLatency =
                pingResult.latencyMs() != null
                        && pingResult.latencyMs()
                        >= WARNING_LATENCY_THRESHOLD_MS;

        boolean warningPacketLoss =
                packetLossResult.hasEnoughSamples()
                        && packetLossResult.packetLossPercent()
                        >= WARNING_PACKET_LOSS_THRESHOLD_PERCENT;

        if (warningLatency || warningPacketLoss) {
            return DeviceStatus.WARNING;
        }

        return DeviceStatus.ONLINE;
    }

    private DeviceStatus evaluatePerformanceStatus(
            DeviceStatus currentStatus,
            DeviceStatus performanceStatus,
            DeviceMonitoringState monitoringState
    ) {

        if (performanceStatus == DeviceStatus.ONLINE) {

            monitoringState.resetConsecutivePerformanceIssueCount();

            if (
                    currentStatus == DeviceStatus.WARNING
                            || currentStatus == DeviceStatus.CRITICAL
            ) {

                int consecutiveHealthyPerformanceCount =
                        monitoringState
                                .increaseConsecutiveHealthyPerformanceCount();

                if (
                        consecutiveHealthyPerformanceCount
                                >= PERFORMANCE_RECOVERY_THRESHOLD
                ) {
                    monitoringState
                            .resetConsecutiveHealthyPerformanceCount();

                    return DeviceStatus.ONLINE;
                }

                return currentStatus;
            }

            monitoringState.resetConsecutiveHealthyPerformanceCount();

            return DeviceStatus.ONLINE;
        }

        monitoringState.resetConsecutiveHealthyPerformanceCount();

        int consecutivePerformanceIssueCount =
                monitoringState
                        .increaseConsecutivePerformanceIssueCount();

        if (
                consecutivePerformanceIssueCount
                        >= PERFORMANCE_ISSUE_THRESHOLD
        ) {
            return performanceStatus;
        }

        return currentStatus;
    }
}