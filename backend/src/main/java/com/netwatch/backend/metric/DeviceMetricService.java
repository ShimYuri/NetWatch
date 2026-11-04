package com.netwatch.backend.metric;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.monitoring.PingResult;
import com.netwatch.backend.metric.dto.DeviceMetricResponse;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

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

    @Transactional(readOnly = true)
    public List<DeviceMetricResponse> getRecentMetrics(
            Long deviceId
    ) {

        // DB에서는 최신순으로 최근 60개를 가져온다.
        List<DeviceMetric> recentMetrics =
                new ArrayList<>(
                        deviceMetricRepository
                                .findTop60ByDevice_IdOrderByCollectedAtDesc(
                                        deviceId
                                )
                );

        // 차트에서는 과거 → 현재 순서가 자연스러우므로
        // 조회 결과를 오래된 순서로 뒤집는다.
        Collections.reverse(recentMetrics);

        return recentMetrics
                .stream()
                .map(DeviceMetricResponse::from)
                .toList();
    }
}