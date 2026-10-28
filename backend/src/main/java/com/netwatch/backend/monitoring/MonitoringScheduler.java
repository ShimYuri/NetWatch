package com.netwatch.backend.monitoring;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class MonitoringScheduler {

    private final DeviceMonitoringService deviceMonitoringService;

    public MonitoringScheduler(
            DeviceMonitoringService deviceMonitoringService
    ) {
        this.deviceMonitoringService = deviceMonitoringService;
    }

    @Scheduled(fixedDelay = 2000)
    public void monitorNetworkDevices() {
        deviceMonitoringService.monitorDevices();
    }
}