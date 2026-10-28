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

    public DeviceMonitoringService(
            DeviceRepository deviceRepository,
            PingCollector pingCollector
    ) {
        this.deviceRepository = deviceRepository;
        this.pingCollector = pingCollector;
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

            DeviceStatus deviceStatus =
                    pingResult.reachable()
                            ? DeviceStatus.ONLINE
                            : DeviceStatus.OFFLINE;

            monitoringDevice.updateStatus(deviceStatus);

            System.out.printf(
                    "[PING] %s (%s) → %s / %s ms%n",
                    monitoringDevice.getName(),
                    monitoringDevice.getIpAddress(),
                    deviceStatus,
                    pingResult.latencyMs()
            );
        }
    }
}