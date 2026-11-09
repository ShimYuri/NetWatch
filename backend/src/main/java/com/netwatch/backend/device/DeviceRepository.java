package com.netwatch.backend.device;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;

public interface DeviceRepository extends JpaRepository<Device, Long> {
    List<Device> findAllByDeletedFalseOrderByIdAsc();
    Optional<Device> findByIdAndDeletedFalse(Long id);
    boolean existsByIpAddress(String ipAddress);
    List<Device> findAllByIpAddressIn(java.util.Collection<String> addresses);
    Optional<Device> findByIpAddress(String ipAddress);
    Optional<Device> findByLocalBindingAndDeletedFalse(String localBinding);
    boolean existsByIpAddressAndIdNot(String ipAddress, Long id);

    // 수집과 수정/삭제를 같은 장비 단위로 직렬화하여 오래된 상태 덮어쓰기를 방지한다.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select d from Device d where d.id = :id and d.deleted = false")
    Optional<Device> findActiveForUpdate(@Param("id") Long id);
}
