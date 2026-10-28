package com.netwatch.backend.monitoring;

public class DeviceMonitoringState {

    private int consecutiveFailureCount;
    private int consecutiveSuccessCount;

    public int increaseConsecutiveFailureCount() {
        consecutiveFailureCount++;
        return consecutiveFailureCount;
    }

    public int increaseConsecutiveSuccessCount() {
        consecutiveSuccessCount++;
        return consecutiveSuccessCount;
    }

    public void resetConsecutiveFailureCount() {
        consecutiveFailureCount = 0;
    }

    public void resetConsecutiveSuccessCount() {
        consecutiveSuccessCount = 0;
    }

    public int getConsecutiveFailureCount() {
        return consecutiveFailureCount;
    }

    public int getConsecutiveSuccessCount() {
        return consecutiveSuccessCount;
    }
}