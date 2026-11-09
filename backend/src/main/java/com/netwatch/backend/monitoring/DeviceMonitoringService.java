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
    private final CommittedMessagePublisher inventoryPublisher;
    private final com.netwatch.backend.localnetwork.LocalNetworkInventory localNetwork;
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
            DeviceMetricPublisher metricPublisher, DeviceStatusPublisher statusPublisher, com.netwatch.backend.localnetwork.LocalNetworkInventory localNetwork, CommittedMessagePublisher inventoryPublisher) {
        this.inventoryPublisher=inventoryPublisher;
        this.localNetwork=localNetwork;
        this.devices = devices; this.ping = ping; this.simulation = simulation; this.lossTracker = lossTracker;
        this.evaluator = evaluator; this.alerts = alerts; this.events = events; this.metrics = metrics;
        this.metricPublisher = metricPublisher; this.statusPublisher = statusPublisher;
    }

    @Transactional
    public void monitorDevice(Long id) {
        var found = devices.findActiveForUpdate(id);
        if (found.isEmpty()) return;
        Device device = found.get();
        LocalDateTime now=LocalDateTime.now();Long gap=device.getLastObservedAt()==null?null:java.time.Duration.between(device.getLastObservedAt(),now).getSeconds();
        if(gap!=null&&gap>30){evaluator.forget(id);lossTracker.forget(id);device.resetProbeStreak();}else gap=null;
        MonitoringSample sample;
        PacketLossResult packetLoss;
        if (device.getCollectionMode() == CollectionMode.SIMULATION) {
            var collector=simulation.getIfAvailable();
            if(collector==null)return;
            sample = collector.collect(device);
            packetLoss = new PacketLossResult(sample.packetLossPercent(), 10);
        } else if(device.getCollectionMode()==CollectionMode.LOCAL_INTERFACE){
            var info=localNetwork.current();
            String error=info.error();
            if(error==null&&info.hasActiveIpv4()&&!info.connected())error="ROUTE_UNKNOWN";
            if(info.connected()&&!device.getIpAddress().equals(info.ipv4())){
                if(devices.existsByIpAddressAndIdNot(info.ipv4(),id))error="LOCAL_IP_CONFLICT";
                else{device.moveLocalAddress(info.ipv4());evaluator.forget(id);lossTracker.forget(id);
                    inventoryPublisher.send("/topic/inventory",java.util.Map.of("deviceId",id,"action","UPDATED"));}
            }
            sample=new MonitoringSample(error==null&&info.connected(),null,null,null,null,null,null,CollectionMode.LOCAL_INTERFACE,LocalDateTime.now(),error,info.describe(),gap);
            packetLoss=new PacketLossResult(0,0);
        } else {
            String mappingError=null;
            if("PRIMARY_GATEWAY".equals(device.getLocalBinding())){
                var info=localNetwork.current();
                if(info.error()!=null||info.gateway()==null)mappingError="GATEWAY_UNKNOWN";
                else if(!device.getIpAddress().equals(info.gateway()))mappingError="GATEWAY_MAPPING_CHANGED";
            }
            PingResult result = mappingError==null?ping.ping(device.getIpAddress()):PingResult.error(mappingError);
            packetLoss = result.collectionError() == null
                    ? lossTracker.recordAndCalculatePacketLoss(id, result.reachable()) : new PacketLossResult(0, 0);
            sample = new MonitoringSample(result.reachable(), result.latencyMs(),
                    result.collectionError() == null ? packetLoss.packetLossPercent() : null,
                    null, null, null, null, CollectionMode.PING, LocalDateTime.now(), result.collectionError(),"source=REAL/PING · Windows ICMP",gap);
        }
        if (sample.reachable()) device.recordResponse(sample.collectedAt());
        DeviceStatus before = device.getStatus();
        PingResult result = new PingResult(sample.reachable(), sample.latencyMs(), sample.collectionError());
        // 수집 오류·서버 재시작 뒤에도 열린 무응답 이벤트의 복구 연속 조건을 유지한다.
        if (sample.collectionError() == null && before == DeviceStatus.COLLECTION_ERROR && events.hasActiveDeviceDown(device)) {
            device.updateStatus(DeviceStatus.OFFLINE);
        }
        DeviceStatus status = evaluator.evaluateStatus(device, result, packetLoss);
        if("ROUTE_UNKNOWN".equals(sample.collectionError()))status=DeviceStatus.UNKNOWN;
        device.recordObservation(sample.reachable(),sample.collectionError()==null,sample.collectedAt());
        events.reconcile(device, EventType.COLLECTION_ERROR,
                sample.collectionError() == null||"ROUTE_UNKNOWN".equals(sample.collectionError()) ? null : EventSeverity.WARNING,
                "실제 관제 확인 불가: " + sample.collectionError() + " (장비 고장 여부를 판단할 수 없습니다)");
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
