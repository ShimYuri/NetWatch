package com.netwatch.backend.connected;

import java.util.List;
import org.springframework.data.jpa.repository.*;

public interface ConnectedEventRepository extends JpaRepository<ConnectedCandidateEvent, Long> {
  @Query("select e from ConnectedCandidateEvent e join fetch e.candidate c where c.networkKey=:key order by e.id desc")
  List<ConnectedCandidateEvent> recent(String key, org.springframework.data.domain.Pageable page);
}
