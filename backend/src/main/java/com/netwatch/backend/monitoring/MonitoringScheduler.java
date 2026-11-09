package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.DeviceRepository;
import org.slf4j.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "netwatch.monitoring.enabled", havingValue = "true", matchIfMissing = true)
public class MonitoringScheduler {
    private static final Logger log = LoggerFactory.getLogger(MonitoringScheduler.class);
    private final DeviceMonitoringService service;
    private final DeviceRepository devices;
    public MonitoringScheduler(DeviceMonitoringService service, DeviceRepository devices) { this.service = service; this.devices = devices; }
    @Scheduled(fixedDelayString = "${netwatch.monitoring.interval-ms:10000}")
    public void monitorNetworkDevices() {
        // 장비별 트랜잭션으로 한 장비의 오류가 나머지 수집을 롤백하지 않도록 한다.
        for (var device : devices.findAllByDeletedFalseOrderByIdAsc()) {
            if (Thread.currentThread().isInterrupted()) break;
            try { service.monitorDevice(device.getId()); }
            catch (Exception ex) { log.error("장비 수집 실패: id={}", device.getId(), ex); }
        }
    }
}
