package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.*;
import com.netwatch.backend.event.MonitoringEventService;
import com.netwatch.backend.metric.DeviceMetricService;
import com.netwatch.backend.websocket.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;

@Service
public class DeviceMonitoringService {
    private final DeviceRepository devices;
    private final PingCollector ping;
    private final SimulationCollector simulation;
    private final DevicePacketLossTracker lossTracker;
    private final DeviceStatusEvaluator evaluator;
    private final PerformanceAlertEvaluator alerts;
    private final MonitoringEventService events;
    private final DeviceMetricService metrics;
    private final DeviceMetricPublisher metricPublisher;
    private final DeviceStatusPublisher statusPublisher;

    public DeviceMonitoringService(DeviceRepository devices, PingCollector ping, SimulationCollector simulation,
            DevicePacketLossTracker lossTracker, DeviceStatusEvaluator evaluator, PerformanceAlertEvaluator alerts,
            MonitoringEventService events, DeviceMetricService metrics,
            DeviceMetricPublisher metricPublisher, DeviceStatusPublisher statusPublisher) {
        this.devices = devices; this.ping = ping; this.simulation = simulation; this.lossTracker = lossTracker;
        this.evaluator = evaluator; this.alerts = alerts; this.events = events; this.metrics = metrics;
        this.metricPublisher = metricPublisher; this.statusPublisher = statusPublisher;
    }

    @Transactional
    public void monitorDevice(Long id) {
        var found = devices.findActiveForUpdate(id);
        if (found.isEmpty()) return;
        Device device = found.get();
        MonitoringSample sample;
        PacketLossResult packetLoss;
        if (device.getCollectionMode() == CollectionMode.SIMULATION) {
            sample = simulation.collect(device);
            packetLoss = new PacketLossResult(sample.packetLossPercent(), 10);
        } else {
            PingResult result = ping.ping(device.getIpAddress());
            packetLoss = lossTracker.recordAndCalculatePacketLoss(id, result.reachable());
            sample = new MonitoringSample(result.reachable(), result.latencyMs(), packetLoss.packetLossPercent(),
                    null, null, null, null, CollectionMode.PING, LocalDateTime.now());
        }
        if (sample.reachable()) device.recordResponse(sample.collectedAt());
        DeviceStatus before = device.getStatus();
        PingResult result = new PingResult(sample.reachable(), sample.latencyMs());
        DeviceStatus status = evaluator.evaluateStatus(device, result, packetLoss);
        status = alerts.evaluate(device, sample, status, packetLoss.hasEnoughSamples());
        device.updateStatus(status);
        if (before != status) {
            events.recordStatusChange(device, before, status);
            statusPublisher.publishDeviceStatusChange(device, result, sample.packetLossPercent());
        }
        metrics.recordMetric(device, sample);
        metricPublisher.publishDeviceMetric(device, sample);
    }
}
