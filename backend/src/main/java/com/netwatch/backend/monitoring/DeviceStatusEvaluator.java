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

    private final Map<Long, DeviceMonitoringState> monitoringStates =
            new ConcurrentHashMap<>();

    public DeviceStatus evaluateStatus(
            Device monitoringDevice,
            PingResult pingResult
    ) {

        DeviceMonitoringState monitoringState =
                monitoringStates.computeIfAbsent(
                        monitoringDevice.getId(),
                        deviceId -> new DeviceMonitoringState()
                );

        DeviceStatus currentStatus =
                monitoringDevice.getStatus();

        if (pingResult.reachable()) {
            return evaluateReachableStatus(
                    currentStatus,
                    monitoringState
            );
        }

        return evaluateUnreachableStatus(
                currentStatus,
                monitoringState
        );
    }

    private DeviceStatus evaluateReachableStatus(
            DeviceStatus currentStatus,
            DeviceMonitoringState monitoringState
    ) {

        monitoringState.resetConsecutiveFailureCount();

        int consecutiveSuccessCount =
                monitoringState.increaseConsecutiveSuccessCount();

        if (currentStatus == DeviceStatus.UNKNOWN) {
            monitoringState.resetConsecutiveSuccessCount();
            return DeviceStatus.ONLINE;
        }

        if (
                currentStatus == DeviceStatus.OFFLINE
                        && consecutiveSuccessCount >= RECOVERY_SUCCESS_THRESHOLD
        ) {
            monitoringState.resetConsecutiveSuccessCount();
            return DeviceStatus.ONLINE;
        }

        return currentStatus;
    }

    private DeviceStatus evaluateUnreachableStatus(
            DeviceStatus currentStatus,
            DeviceMonitoringState monitoringState
    ) {

        monitoringState.resetConsecutiveSuccessCount();

        int consecutiveFailureCount =
                monitoringState.increaseConsecutiveFailureCount();

        if (consecutiveFailureCount >= OFFLINE_FAILURE_THRESHOLD) {
            monitoringState.resetConsecutiveFailureCount();
            return DeviceStatus.OFFLINE;
        }

        return currentStatus;
    }
}