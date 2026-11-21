package com.netwatch.backend.snmp;

import com.netwatch.backend.device.*;
import com.netwatch.backend.snmp.SnmpModels.*;
import com.netwatch.backend.traffic.*;
import com.netwatch.backend.websocket.CommittedMessagePublisher;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SnmpStore {
  private final SnmpRepository repository;
  private final DeviceRepository devices;
  private final TrafficStore traffic;
  private final TrafficRateCalculator rates;
  private final CommittedMessagePublisher publisher;

  public SnmpStore(
      SnmpRepository repository,
      DeviceRepository devices,
      TrafficStore traffic,
      TrafficRateCalculator rates,
      CommittedMessagePublisher publisher) {
    this.repository = repository;
    this.devices = devices;
    this.traffic = traffic;
    this.rates = rates;
    this.publisher = publisher;
  }

  @Transactional
  public void approve(long id, String profileId, String expectedIp, String fingerprint) {
    var d =
        devices
            .findActiveForUpdate(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "장비를 찾을 수 없습니다."));
    if (!d.getIpAddress().equals(expectedIp) || d.getCollectionMode() != CollectionMode.PING)
      throw new ResponseStatusException(HttpStatus.CONFLICT, "장비 주소 또는 수집 모드가 변경됐습니다.");
    var e = repository.findById(id).orElseGet(() -> new SnmpEnrollment(d));
    e.enabled = true;
    e.profileId = profileId;
    e.expectedIp = expectedIp;
    e.networkFingerprint = fingerprint;
    e.approvedAt = Instant.now();
    e.status = State.STALE;
    e.lastCheckedAt = null;
    e.errorCode = null;
    repository.saveAndFlush(e);
    d.setSnmpEnabled(true);
    rates.forget(id, TrafficModels.Source.SNMP);
    publisher.send("/topic/inventory", Map.of("deviceId", id, "action", "UPDATED"));
  }

  @Transactional
  public void disable(long id) {
    var d =
        devices
            .findActiveForUpdate(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "장비를 찾을 수 없습니다."));
    repository
        .findById(id)
        .ifPresent(
            e -> {
              e.enabled = false;
              e.status = State.NOT_CONFIGURED;
            });
    d.setSnmpEnabled(false);
    rates.forget(id, TrafficModels.Source.SNMP);
    publisher.send("/topic/inventory", Map.of("deviceId", id, "action", "UPDATED"));
  }

  @Transactional
  public void saveResult(long id, Instant approvedAt, Result result) {
    var d = devices.findActiveForUpdate(id).orElse(null);
    if (d == null || !d.isSnmpEnabled() || d.getCollectionMode() != CollectionMode.PING) return;
    var e = repository.findById(id).orElse(null);
    if (e == null
        || !e.enabled
        || !Objects.equals(e.approvedAt, approvedAt)
        || !e.expectedIp.equals(d.getIpAddress())) return;
    if (result.state() != State.CONNECTED
        || e.uptimeTicks != null
            && result.uptimeTicks() != null
            && result.uptimeTicks() < e.uptimeTicks) rates.forget(id, TrafficModels.Source.SNMP);
    e.status = result.state();
    e.errorCode = result.errorCode();
    e.lastCheckedAt = Instant.now();
    if (result.sysDescr() != null) e.sysDescr = result.sysDescr();
    if (result.uptimeTicks() != null) e.uptimeTicks = result.uptimeTicks();
    traffic.record(id, result.interfaces());
  }
}
