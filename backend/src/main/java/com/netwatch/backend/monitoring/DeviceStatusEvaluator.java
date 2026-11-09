package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceStatus;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class DeviceStatusEvaluator {

    @Value("${netwatch.monitoring.offline-failures:3}")
    private int OFFLINE_FAILURE_THRESHOLD = 3;
    @Value("${netwatch.monitoring.recovery-successes:2}")
    private int RECOVERY_SUCCESS_THRESHOLD = 2;

    @Value("${netwatch.monitoring.performance-failures:3}")
    private int PERFORMANCE_ISSUE_THRESHOLD = 3;
    @Value("${netwatch.monitoring.performance-recoveries:2}")
    private int PERFORMANCE_RECOVERY_THRESHOLD = 2;

    @Value("${netwatch.monitoring.latency-warning-ms:100}")
    private long WARNING_LATENCY_THRESHOLD_MS = 100;
    @Value("${netwatch.monitoring.latency-critical-ms:200}")
    private long CRITICAL_LATENCY_THRESHOLD_MS = 200;

    @Value("${netwatch.monitoring.packet-loss-warning:1.0}")
    private double WARNING_PACKET_LOSS_THRESHOLD_PERCENT = 1.0;
    @Value("${netwatch.monitoring.packet-loss-critical:5.0}")
    private double CRITICAL_PACKET_LOSS_THRESHOLD_PERCENT = 5.0;

    private final Map<Long, DeviceMonitoringState> monitoringStates =
            new ConcurrentHashMap<>();

    public void forget(Long deviceId) { monitoringStates.remove(deviceId); }

    public DeviceStatus evaluateStatus(
            Device monitoringDevice,
            PingResult pingResult,
            PacketLossResult packetLossResult
    ) {

        if (pingResult.collectionError() != null) {
            // 수집기 오류는 연속 ICMP 실패 횟수에 포함하지 않는다.
            forget(monitoringDevice.getId());
            return DeviceStatus.COLLECTION_ERROR;
        }
        DeviceMonitoringState monitoringState =
                monitoringStates.computeIfAbsent(
                        monitoringDevice.getId(),
                        deviceId -> {var state=new DeviceMonitoringState();for(int n=0;n<Math.min(monitoringDevice.getConsecutiveFailures(),1000);n++)state.increaseConsecutiveFailureCount();return state;}
                );

        DeviceStatus currentStatus =
                monitoringDevice.getStatus() == DeviceStatus.COLLECTION_ERROR
                        ? DeviceStatus.UNKNOWN : monitoringDevice.getStatus();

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