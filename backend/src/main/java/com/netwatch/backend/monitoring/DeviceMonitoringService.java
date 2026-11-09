package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.*;
import com.netwatch.backend.event.*;
import com.netwatch.backend.metric.DeviceMetricService;
import com.netwatch.backend.websocket.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;

@Service
public class DeviceMonitoringService {
    private final DeviceRepository devices;
    private final PingCollector ping;
    private final org.springframework.beans.factory.ObjectProvider<DevelopmentMetricCollector> simulation;
    private final DevicePacketLossTracker lossTracker;
    private final DeviceStatusEvaluator evaluator;
    private final PerformanceAlertEvaluator alerts;
    private final MonitoringEventService events;
    private final DeviceMetricService metrics;
    private final DeviceMetricPublisher metricPublisher;
    private final DeviceStatusPublisher statusPublisher;

    public DeviceMonitoringService(DeviceRepository devices, PingCollector ping, org.springframework.beans.factory.ObjectProvider<DevelopmentMetricCollector> simulation,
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
            var collector=simulation.getIfAvailable();
            if(collector==null)return;
            sample = collector.collect(device);
            packetLoss = new PacketLossResult(sample.packetLossPercent(), 10);
        } else {
            PingResult result = ping.ping(device.getIpAddress());
            packetLoss = result.collectionError() == null
                    ? lossTracker.recordAndCalculatePacketLoss(id, result.reachable()) : new PacketLossResult(0, 0);
            sample = new MonitoringSample(result.reachable(), result.latencyMs(),
                    result.collectionError() == null ? packetLoss.packetLossPercent() : null,
                    null, null, null, null, CollectionMode.PING, LocalDateTime.now(), result.collectionError());
        }
        if (sample.reachable()) device.recordResponse(sample.collectedAt());
        DeviceStatus before = device.getStatus();
        PingResult result = new PingResult(sample.reachable(), sample.latencyMs(), sample.collectionError());
        // 수집 오류·서버 재시작 뒤에도 열린 무응답 이벤트의 복구 연속 조건을 유지한다.
        if (sample.collectionError() == null && before == DeviceStatus.COLLECTION_ERROR && events.hasActiveDeviceDown(device)) {
            device.updateStatus(DeviceStatus.OFFLINE);
        }
        DeviceStatus status = evaluator.evaluateStatus(device, result, packetLoss);
        events.reconcile(device, EventType.COLLECTION_ERROR,
                sample.collectionError() == null ? null : EventSeverity.WARNING,
                "Ping 수집기 오류: " + sample.collectionError() + " (장비 고장 여부를 판단할 수 없습니다)");
        if (sample.collectionError() == null) status = alerts.evaluate(device, sample, status, packetLoss.hasEnoughSamples());
        device.updateStatus(status);
        if (before != status) {
            events.recordStatusChange(device, before, status);
            statusPublisher.publishDeviceStatusChange(device, result, sample.packetLossPercent());
        }
        metrics.recordMetric(device, sample);
        metricPublisher.publishDeviceMetric(device, sample);
    }
}
