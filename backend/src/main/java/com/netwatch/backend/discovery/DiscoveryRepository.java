package com.netwatch.backend.discovery;

import com.netwatch.backend.discovery.DiscoveryModels.State;
import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DiscoveryRepository extends JpaRepository<DiscoverySession, Long> {
  List<DiscoverySession> findTop30ByOrderByIdDesc();

  List<DiscoverySession> findTop30ByIdLessThanOrderByIdDesc(Long before);

  List<DiscoverySession> findByStateInAndDeadlineAtBefore(List<State> states, Instant time);
}
