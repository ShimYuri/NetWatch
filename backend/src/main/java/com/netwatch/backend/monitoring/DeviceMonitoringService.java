package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceRepository;
import com.netwatch.backend.device.DeviceStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class DeviceMonitoringService {

    private final DeviceRepository deviceRepository;
    private final PingCollector pingCollector;
    private final DeviceStatusEvaluator deviceStatusEvaluator;

    public DeviceMonitoringService(
            DeviceRepository deviceRepository,
            PingCollector pingCollector,
            DeviceStatusEvaluator deviceStatusEvaluator
    ) {
        this.deviceRepository = deviceRepository;
        this.pingCollector = pingCollector;
        this.deviceStatusEvaluator = deviceStatusEvaluator;
    }

    @Transactional
    public void monitorDevices() {

        List<Device> monitoringDevices =
                deviceRepository.findAll();

        for (Device monitoringDevice : monitoringDevices) {

            PingResult pingResult =
                    pingCollector.ping(
                            monitoringDevice.getIpAddress()
                    );

            DeviceStatus previousStatus =
                    monitoringDevice.getStatus();

            DeviceStatus evaluatedStatus =
                    deviceStatusEvaluator.evaluateStatus(
                            monitoringDevice,
                            pingResult
                    );

            if (previousStatus != evaluatedStatus) {
                monitoringDevice.updateStatus(evaluatedStatus);
            }

            System.out.printf(
                    "[PING] %s (%s) -> reachable=%s / latency=%s ms / status=%s%n",
                    monitoringDevice.getName(),
                    monitoringDevice.getIpAddress(),
                    pingResult.reachable(),
                    pingResult.latencyMs(),
                    evaluatedStatus
            );
        }
    }
}