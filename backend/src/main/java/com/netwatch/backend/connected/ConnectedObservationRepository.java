package com.netwatch.backend.connected;

import java.util.*;
import org.springframework.data.jpa.repository.*;

public interface ConnectedObservationRepository extends JpaRepository<ConnectedObservation, Long> {
  Optional<ConnectedObservation> findTopByCandidate_IdAndSourceOrderByObservedAtDescIdDesc(long id,String source);
  @Query("select o.sourceObservationId from ConnectedObservation o where o.candidate.id=:id and o.sourceObservationId is not null")
  List<Long> sourceIds(long id);
  @Modifying @Query("delete from ConnectedObservation o where o.candidate.id=:id") void erase(long id);
  interface CountRow { Long getCandidateId(); Long getTimes(); }
  @Query("select o.candidate.id as candidateId, sum(case when o.method in :methods or o.responseStatus=:response then coalesce(o.occurrences,1L) else 0L end) as times from ConnectedObservation o group by o.candidate.id")
  List<CountRow> totals(java.util.Collection<com.netwatch.backend.discovery.DiscoveryModels.Method> methods,com.netwatch.backend.discovery.DiscoveryModels.ResponseStatus response);
  interface AddressRow { String getIpAddress(); String getMacAddress(); java.time.Instant getFirstSeenAt(); java.time.Instant getLastSeenAt(); Long getObservations(); }
  @Query("select o.ipAddress as ipAddress,o.macAddress as macAddress,min(o.observedAt) as firstSeenAt,max(coalesce(o.lastObservedAt,o.observedAt)) as lastSeenAt,sum(coalesce(o.occurrences,1L)) as observations from ConnectedObservation o where o.candidate.id=:id group by o.ipAddress,o.macAddress order by min(o.observedAt)")
  List<AddressRow> addresses(long id);
  boolean existsBySourceObservationId(Long id);
  List<ConnectedObservation> findTop100ByCandidate_IdOrderByObservedAtDescIdDesc(long id);
}
