package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceRepository;
import com.netwatch.backend.device.DeviceStatus;
import com.netwatch.backend.event.MonitoringEventService;
import com.netwatch.backend.metric.DeviceMetricService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class DeviceMonitoringService {

    private final DeviceRepository deviceRepository;
    private final PingCollector pingCollector;
    private final DeviceStatusEvaluator deviceStatusEvaluator;
    private final MonitoringEventService monitoringEventService;
    private final DeviceMetricService deviceMetricService;
    private final DevicePacketLossTracker devicePacketLossTracker;

    public DeviceMonitoringService(
            DeviceRepository deviceRepository,
            PingCollector pingCollector,
            DeviceStatusEvaluator deviceStatusEvaluator,
            MonitoringEventService monitoringEventService,
            DeviceMetricService deviceMetricService,
            DevicePacketLossTracker devicePacketLossTracker
    ) {
        this.deviceRepository = deviceRepository;
        this.pingCollector = pingCollector;
        this.deviceStatusEvaluator = deviceStatusEvaluator;
        this.monitoringEventService = monitoringEventService;
        this.deviceMetricService = deviceMetricService;
        this.devicePacketLossTracker = devicePacketLossTracker;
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

            PacketLossResult packetLossResult =
                    devicePacketLossTracker.recordAndCalculatePacketLoss(
                            monitoringDevice.getId(),
                            pingResult.reachable()
                    );

            deviceMetricService.recordMetric(
                    monitoringDevice,
                    pingResult,
                    packetLossResult.packetLossPercent()
            );

            DeviceStatus previousStatus =
                    monitoringDevice.getStatus();

            DeviceStatus evaluatedStatus =
                    deviceStatusEvaluator.evaluateStatus(
                            monitoringDevice,
                            pingResult,
                            packetLossResult
                    );

            if (previousStatus != evaluatedStatus) {

                if (evaluatedStatus == DeviceStatus.OFFLINE) {
                    monitoringEventService.recordDeviceDown(
                            monitoringDevice
                    );
                }

                if (
                        previousStatus == DeviceStatus.OFFLINE
                                && evaluatedStatus != DeviceStatus.OFFLINE
                ) {
                    monitoringEventService.recordDeviceRecovery(
                            monitoringDevice
                    );
                }

                monitoringDevice.updateStatus(evaluatedStatus);
            }

            System.out.printf(
                    "[PING] %s (%s) -> reachable=%s / latency=%s ms / packetLoss=%.1f%% / status=%s%n",
                    monitoringDevice.getName(),
                    monitoringDevice.getIpAddress(),
                    pingResult.reachable(),
                    pingResult.latencyMs(),
                    packetLossResult.packetLossPercent(),
                    evaluatedStatus
            );
        }
    }
}