package com.netwatch.backend.discovery;

import com.netwatch.backend.discovery.DiscoveryModels.State;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DiscoveryRepository extends JpaRepository<DiscoverySession, Long> {
  Optional<DiscoverySession> findTopByGatewayAndPassiveCidrAndInterfaceNameOrderByIdDesc(String gateway, String cidr, String iface);

  List<DiscoverySession> findTop30ByOrderByIdDesc();

  List<DiscoverySession> findTop30ByIdLessThanOrderByIdDesc(Long before);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  List<DiscoverySession> findByStateInAndDeadlineAtBefore(List<State> states, Instant time);

  // 저장·취소·종료는 짧은 트랜잭션에서 같은 세션 행을 순서대로 갱신한다.
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select s from DiscoverySession s where s.id = :id")
  Optional<DiscoverySession> findLockedById(@Param("id") long id);
}
