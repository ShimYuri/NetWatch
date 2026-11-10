package com.netwatch.backend.connected;

import java.util.*;
import org.springframework.data.jpa.repository.*;

public interface ConnectedObservationRepository extends JpaRepository<ConnectedObservation, Long> {
  boolean existsBySourceObservationId(Long id);
  List<ConnectedObservation> findTop100ByCandidate_IdOrderByObservedAtDescIdDesc(long id);
}
