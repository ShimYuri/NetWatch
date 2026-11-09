package com.netwatch.backend.snmp;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SnmpRepository extends JpaRepository<SnmpEnrollment, Long> {
  List<SnmpEnrollment> findAllByEnabledTrue();
}
