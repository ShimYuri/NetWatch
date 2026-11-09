package com.netwatch.backend.traffic;

import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;

public interface TrafficRepository extends JpaRepository<TrafficMetric, Long> {
  @Query(
      "select t from TrafficMetric t join fetch t.device d where d.deleted=false and t.id in"
          + " (select max(x.id) from TrafficMetric x group by"
          + " x.device.id,x.dataSource,x.interfaceId) order by t.counterAt desc")
  List<TrafficMetric> latest(Pageable page);

  @Query(
      "select t from TrafficMetric t join fetch t.device where t.device.id=:deviceId and"
          + " t.counterAt>=:since order by t.counterAt desc,t.id desc")
  List<TrafficMetric> history(long deviceId, Instant since, Pageable page);
}
