package com.netwatch.backend.metric;

import com.netwatch.backend.device.*;
import com.netwatch.backend.metric.dto.DeviceMetricResponse;
import com.netwatch.backend.monitoring.MonitoringSample;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.time.*;
import java.util.*;

@Service
public class DeviceMetricService {
    private final DeviceMetricRepository repository;
    private final com.netwatch.backend.monitoring.MonitoringPolicy policy;
    private final DeviceRepository devices;
    @Value("${netwatch.monitoring.metric-save-seconds:10}") private long saveInterval = 10;
    public DeviceMetricService(DeviceMetricRepository repository, DeviceRepository devices, com.netwatch.backend.monitoring.MonitoringPolicy policy) {
        this.policy=policy; this.repository = repository; this.devices = devices;
    }
    @Transactional
    public void recordMetric(Device device, MonitoringSample sample) {
        // DB 기준으로 저장 간격을 판단하여 재시작/롤백 후에도 일관성을 유지한다.
        var recent = repository.findFirstByDevice_IdOrderByCollectedAtDesc(device.getId());
        if (sample.dataSource() != CollectionMode.SIMULATION || recent.isEmpty() || Duration.between(recent.get().getCollectedAt(), sample.collectedAt()).getSeconds() >= saveInterval) {
            repository.save(new DeviceMetric(device, sample));
        }
    }
    @Transactional(readOnly = true)
    public List<DeviceMetricResponse> getRecentMetrics(Long deviceId) {
        Device device = devices.findByIdAndDeletedFalse(deviceId).filter(policy::visible).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "장비를 찾을 수 없습니다."));
        var recent = new ArrayList<>(device.getMonitoringStartedAt() == null
                ? repository.findTop60ByDevice_IdOrderByCollectedAtDesc(deviceId)
                : repository.findTop60ByDevice_IdAndCollectedAtGreaterThanEqualOrderByCollectedAtDesc(deviceId, device.getMonitoringStartedAt()));
        Collections.reverse(recent);
        return recent.stream().map(DeviceMetricResponse::from).toList();
    }
    @Transactional(readOnly = true)
    public List<DeviceMetricResponse> getLatestMetrics() {
        return repository.findLatestForActiveDevices().stream().filter(m->policy.visible(m.getDevice())).map(DeviceMetricResponse::from).toList();
    }
}
