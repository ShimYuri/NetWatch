package com.netwatch.backend.metric;

import org.springframework.data.jpa.repository.*;
import java.util.List;
import java.util.Optional;
import java.time.LocalDateTime;
import org.springframework.data.repository.query.Param;

public interface DeviceMetricRepository extends JpaRepository<DeviceMetric, Long> {
    Optional<DeviceMetric> findFirstByDevice_IdOrderByCollectedAtDesc(Long deviceId);
    List<DeviceMetric> findTop60ByDevice_IdOrderByCollectedAtDesc(Long deviceId);
    List<DeviceMetric> findTop60ByDevice_IdAndCollectedAtGreaterThanEqualOrderByCollectedAtDesc(Long deviceId, LocalDateTime since);
    interface QualityTotals {
        long getAttempts(); Long getSuccesses(); Long getErrors(); Double getAverage(); Long getMinimum(); Long getMaximum();
        LocalDateTime getFirstTime(); LocalDateTime getLastTime();
    }
    @Query("""
        select count(m) as attempts,
        sum(case when m.collectionError is null and m.reachable = true then 1 else 0 end) as successes,
        sum(case when m.collectionError is not null then 1 else 0 end) as errors,
        avg(m.latencyMs) as average, min(m.latencyMs) as minimum, max(m.latencyMs) as maximum,
        min(m.collectedAt) as firstTime, max(m.collectedAt) as lastTime
        from DeviceMetric m where m.device.id = :deviceId and m.probeRecorded = true
        and m.dataSource = com.netwatch.backend.device.CollectionMode.PING
        and m.collectedAt >= :since and m.collectedAt <= :until
        """)
    QualityTotals quality(@Param("deviceId") Long deviceId, @Param("since") LocalDateTime since, @Param("until") LocalDateTime until);
    @Query("select m from DeviceMetric m join fetch m.device d where d.deleted = false and (d.monitoringStartedAt is null or m.collectedAt >= d.monitoringStartedAt) and m.collectedAt = (select max(m2.collectedAt) from DeviceMetric m2 where m2.device = d)")
    List<DeviceMetric> findLatestForActiveDevices();
}
