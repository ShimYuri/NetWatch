package com.netwatch.backend.discovery;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DiscoveredDeviceRepository extends JpaRepository<DiscoveredDevice, Long> {
  @org.springframework.data.jpa.repository.Query("select coalesce(max(d.id),0) from DiscoveredDevice d")
  long highestId();
  List<DiscoveredDevice> findBySession_IdOrderByIdAsc(Long id);
}
