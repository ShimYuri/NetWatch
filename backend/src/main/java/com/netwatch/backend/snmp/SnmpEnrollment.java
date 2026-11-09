package com.netwatch.backend.snmp;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.snmp.SnmpModels.State;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "snmp_enrollments")
public class SnmpEnrollment {
  @Id Long deviceId;

  @MapsId
  @OneToOne(fetch = FetchType.LAZY)
  @JoinColumn(name = "device_id")
  Device device;

  @Version Long version;
  boolean enabled;

  @Column(length = 40)
  String profileId;

  @Column(length = 64)
  String networkFingerprint;

  @Column(length = 15)
  String expectedIp;

  Instant approvedAt;
  Instant lastCheckedAt;

  @Enumerated(EnumType.STRING)
  State status = State.NOT_CONFIGURED;

  @Column(length = 512)
  String sysDescr;

  Long uptimeTicks;

  @Column(length = 80)
  String errorCode;

  protected SnmpEnrollment() {}

  SnmpEnrollment(Device device) {
    this.device = device;
    deviceId = device.getId();
  }
}
