package com.netwatch.backend.connected;

import jakarta.persistence.LockModeType;
import java.util.*;
import org.springframework.data.jpa.repository.*;

public interface ConnectedCandidateRepository extends JpaRepository<ConnectedCandidate, Long> {
  Optional<ConnectedCandidate> findByIdentityKey(String key);
  List<ConnectedCandidate> findTop1000ByOrderByLastSeenAtDescIdDesc();
  List<ConnectedCandidate> findByNetworkKeyAndIpAddress(String key, String ip);
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select c from ConnectedCandidate c where c.id=:id")
  Optional<ConnectedCandidate> locked(long id);
}
