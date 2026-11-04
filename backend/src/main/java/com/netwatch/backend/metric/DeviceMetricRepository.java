package com.netwatch.backend.metric;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface DeviceMetricRepository
        extends JpaRepository<DeviceMetric, Long> {

    // DeviceMetric.device.id를 기준으로
    // 특정 장비의 최근 Metric 60개를 가져온다.
    List<DeviceMetric>
    findTop60ByDevice_IdOrderByCollectedAtDesc(
            Long deviceId
    );
}