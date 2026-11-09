package com.netwatch.backend.discovery;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DiscoveredDeviceRepository extends JpaRepository<DiscoveredDevice, Long> {
  List<DiscoveredDevice> findBySession_IdOrderByIdAsc(Long id);
}
