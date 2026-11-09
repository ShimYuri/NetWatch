package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.*;
import com.netwatch.backend.event.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class PerformanceAlertEvaluator {
    private final MonitoringEventService events;
    @Value("${netwatch.monitoring.cpu-warning:80}") private double cpuWarning = 80;
    @Value("${netwatch.monitoring.cpu-critical:90}") private double cpuCritical = 90;
    @Value("${netwatch.monitoring.memory-warning:80}") private double memoryWarning = 80;
    @Value("${netwatch.monitoring.memory-critical:90}") private double memoryCritical = 90;
    @Value("${netwatch.monitoring.latency-warning-ms:100}") private double latencyWarning = 100;
    @Value("${netwatch.monitoring.latency-critical-ms:200}") private double latencyCritical = 200;
    @Value("${netwatch.monitoring.packet-loss-warning:1}") private double lossWarning = 1;
    @Value("${netwatch.monitoring.packet-loss-critical:5}") private double lossCritical = 5;
    public PerformanceAlertEvaluator(MonitoringEventService events) { this.events = events; }
    public DeviceStatus evaluate(Device device, MonitoringSample sample, DeviceStatus status, boolean enoughLossSamples) {
        boolean down = status == DeviceStatus.OFFLINE;
        if (down || sample.reachable()) {
            events.reconcile(device, EventType.DEVICE_DOWN, down ? EventSeverity.CRITICAL : null,
                    device.getCollectionMode()==CollectionMode.LOCAL_INTERFACE?device.getName()+" 로컬 인터페이스 연결 또는 IPv4 없음. 케이블·어댑터·IP 설정을 확인하세요.":device.getName() + " ICMP 응답 없음. 방화벽·경로·전원 상태를 확인하세요. 장비 고장을 확정하지 않습니다.");
        }
        // 연결 실패 시 성능값을 0으로 간주하지 않는다. 기존 성능 Alert는 복구 응답에서 판단한다.
        if (!sample.reachable() || down) return status;
        EventSeverity cpu = severity(sample.cpuPercent(), cpuWarning, cpuCritical);
        EventSeverity memory = severity(sample.memoryPercent(), memoryWarning, memoryCritical);
        events.reconcile(device, EventType.CPU_HIGH, cpu, "CPU 사용률 임계치 초과: " + sample.cpuPercent() + "% (시뮬레이션)");
        events.reconcile(device, EventType.MEMORY_HIGH, memory, "메모리 사용률 임계치 초과: " + sample.memoryPercent() + "% (시뮬레이션)");
        events.reconcile(device, EventType.LATENCY_HIGH, severity(sample.latencyMs() == null ? null : sample.latencyMs().doubleValue(), latencyWarning, latencyCritical), "Ping 지연시간 임계치 초과");
        events.reconcile(device, EventType.PACKET_LOSS_HIGH, enoughLossSamples ? severity(sample.packetLossPercent(), lossWarning, lossCritical) : null, "패킷 손실 임계치 초과");
        if (cpu == EventSeverity.CRITICAL || memory == EventSeverity.CRITICAL) return DeviceStatus.CRITICAL;
        if ((cpu == EventSeverity.WARNING || memory == EventSeverity.WARNING) && status == DeviceStatus.ONLINE) return DeviceStatus.WARNING;
        return status;
    }
    private EventSeverity severity(Double value, double warning, double critical) {
        if (value == null || value < warning) return null;
        return value >= critical ? EventSeverity.CRITICAL : EventSeverity.WARNING;
    }
}
