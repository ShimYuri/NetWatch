package com.netwatch.backend.monitoring;

public class DeviceMonitoringState {

    private int consecutiveFailureCount;
    private int consecutiveSuccessCount;
    private int consecutivePerformanceIssueCount;
    private int consecutiveHealthyPerformanceCount;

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

    public int increaseConsecutivePerformanceIssueCount() {
        consecutivePerformanceIssueCount++;
        return consecutivePerformanceIssueCount;
    }

    public int increaseConsecutiveHealthyPerformanceCount() {
        consecutiveHealthyPerformanceCount++;
        return consecutiveHealthyPerformanceCount;
    }

    public void resetConsecutivePerformanceIssueCount() {
        consecutivePerformanceIssueCount = 0;
    }

    public void resetConsecutiveHealthyPerformanceCount() {
        consecutiveHealthyPerformanceCount = 0;
    }
}