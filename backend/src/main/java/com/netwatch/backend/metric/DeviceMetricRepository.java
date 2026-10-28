package com.netwatch.backend.metric;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DeviceMetricRepository
        extends JpaRepository<DeviceMetric, Long> {
}