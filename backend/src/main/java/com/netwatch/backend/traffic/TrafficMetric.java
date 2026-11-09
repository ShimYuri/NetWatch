package com.netwatch.backend.traffic;

import static com.netwatch.backend.traffic.TrafficModels.*;

import com.netwatch.backend.device.Device;
import jakarta.persistence.*;
import java.math.BigInteger;
import java.time.Instant;

@Entity
@Table(
    name = "interface_traffic",
    indexes = {
      @Index(name = "idx_traffic_device_time", columnList = "device_id,counterAt"),
      @Index(
          name = "idx_traffic_interface_time",
          columnList = "device_id,dataSource,interfaceId,counterAt")
    })
public class TrafficMetric {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  Long id;

  @ManyToOne(fetch = FetchType.LAZY)
  @JoinColumn(name = "device_id", nullable = false)
  Device device;

  @Column(length = 100, nullable = false)
  String interfaceId;

  @Column(length = 300, nullable = false)
  String interfaceName;

  String interfaceKind;
  boolean primaryInterface;
  boolean connected;

  @Enumerated(EnumType.STRING)
  Source dataSource;

  @Enumerated(EnumType.STRING)
  Status status;

  @Column(precision = 21, scale = 0)
  BigInteger rxBytes;

  @Column(precision = 21, scale = 0)
  BigInteger txBytes;

  @Column(precision = 21, scale = 0)
  BigInteger rxPackets;

  @Column(precision = 21, scale = 0)
  BigInteger txPackets;

  @Column(precision = 21, scale = 0)
  BigInteger errors;

  @Column(precision = 21, scale = 0)
  BigInteger discards;

  Double rxBytesPerSecond;
  Double txBytesPerSecond;
  int counterBits;

  @Column(nullable = false)
  Instant counterAt;

  @Column(nullable = false)
  Instant collectedAt;

  @Column(length = 80)
  String errorCode;

  protected TrafficMetric() {}

  TrafficMetric(Device device, Observation o, Rates r) {
    this.device = device;
    interfaceId = o.interfaceId();
    interfaceName = o.interfaceName();
    interfaceKind = o.interfaceKind();
    primaryInterface = o.primaryInterface();
    connected = o.connected();
    dataSource = o.source();
    status = r.status();
    rxBytes = o.rxBytes();
    txBytes = o.txBytes();
    rxPackets = o.rxPackets();
    txPackets = o.txPackets();
    errors = o.errors();
    discards = o.discards();
    rxBytesPerSecond = r.rxBytesPerSecond();
    txBytesPerSecond = r.txBytesPerSecond();
    counterBits = o.counterBits();
    counterAt = o.counterAt();
    collectedAt = Instant.now();
    errorCode = o.errorCode();
  }

  public Sample response() {
    return new Sample(
        id,
        device.getId(),
        interfaceId,
        interfaceName,
        interfaceKind,
        primaryInterface,
        connected,
        dataSource,
        "INTERFACE_TRAFFIC",
        string(rxBytes),
        string(txBytes),
        string(rxPackets),
        string(txPackets),
        string(errors),
        string(discards),
        rxBytesPerSecond,
        txBytesPerSecond,
        rxBytesPerSecond == null ? null : rxBytesPerSecond * 8 / 1_000_000,
        txBytesPerSecond == null ? null : txBytesPerSecond * 8 / 1_000_000,
        counterBits,
        counterAt,
        collectedAt,
        status,
        errorCode);
  }

  private static String string(BigInteger n) {
    return n == null ? null : n.toString();
  }
}
