package com.netwatch.backend.metric;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.monitoring.PingResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class DeviceMetricService {

    private static final long METRIC_SAVE_INTERVAL_SECONDS = 10;

    private final DeviceMetricRepository deviceMetricRepository;

    private final Map<Long, LocalDateTime> lastSavedTimes =
            new ConcurrentHashMap<>();

    public DeviceMetricService(
            DeviceMetricRepository deviceMetricRepository
    ) {
        this.deviceMetricRepository = deviceMetricRepository;
    }

    @Transactional
    public void recordMetric(
            Device monitoringDevice,
            PingResult pingResult,
            double packetLossPercent
    ) {

        if (!shouldSaveMetric(monitoringDevice.getId())) {
            return;
        }

        DeviceMetric deviceMetric =
                new DeviceMetric(
                        monitoringDevice,
                        pingResult.reachable(),
                        pingResult.latencyMs(),
                        packetLossPercent
                );

        deviceMetricRepository.save(deviceMetric);

        lastSavedTimes.put(
                monitoringDevice.getId(),
                LocalDateTime.now()
        );
    }

    private boolean shouldSaveMetric(Long deviceId) {

        LocalDateTime lastSavedTime =
                lastSavedTimes.get(deviceId);

        if (lastSavedTime == null) {
            return true;
        }

        long elapsedSeconds =
                Duration.between(
                        lastSavedTime,
                        LocalDateTime.now()
                ).getSeconds();

        return elapsedSeconds
                >= METRIC_SAVE_INTERVAL_SECONDS;
    }
}