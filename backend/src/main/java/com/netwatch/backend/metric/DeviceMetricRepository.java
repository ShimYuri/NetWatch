package com.netwatch.backend.metric;

import org.springframework.data.jpa.repository.*;
import java.util.List;
import java.util.Optional;

public interface DeviceMetricRepository extends JpaRepository<DeviceMetric, Long> {
    Optional<DeviceMetric> findFirstByDevice_IdOrderByCollectedAtDesc(Long deviceId);
    List<DeviceMetric> findTop60ByDevice_IdOrderByCollectedAtDesc(Long deviceId);
    @Query("select m from DeviceMetric m join fetch m.device d where d.deleted = false and m.collectedAt = (select max(m2.collectedAt) from DeviceMetric m2 where m2.device = d)")
    List<DeviceMetric> findLatestForActiveDevices();
}
