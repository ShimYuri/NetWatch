package com.netwatch.backend.metric;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.CollectionMode;
import com.netwatch.backend.monitoring.MonitoringSample;
import jakarta.persistence.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "metric_history", indexes = @Index(name = "idx_metric_device_time", columnList = "device_id,collected_at"))
public class DeviceMetric {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "device_id", nullable = false)
    private Device device;

    @Column(name = "reachable", nullable = false)
    private boolean reachable;

    @Column(name = "latency_ms")
    private Long latencyMs;

    @Column(name = "packet_loss_percent")
    private Double packetLossPercent;

    @Column(name = "collected_at", nullable = false)
    private LocalDateTime collectedAt;

    private String collectionError;
    @Column(length=16000) private String observationDetails;
    private Long collectionGapSeconds;
    private Integer consecutiveFailures;
    public String getObservationDetails(){return observationDetails;}
    public Long getCollectionGapSeconds(){return collectionGapSeconds;}
    public Integer getConsecutiveFailures(){return consecutiveFailures;}
    // 과거에 간격 저장한 행을 전체 시도 통계로 오인하지 않도록 신규 Ping 표본만 표시한다.
    private Boolean probeRecorded;
    public String getCollectionError() { return collectionError; }
    public Boolean getProbeRecorded() { return probeRecorded; }
    private Double cpuPercent;
    private Double memoryPercent;
    private Double networkInMbps;
    private Double networkOutMbps;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @org.hibernate.annotations.ColumnDefault("'PING'")
    private CollectionMode dataSource = CollectionMode.PING;

    public DeviceMetric(Device device, MonitoringSample sample) {
        this(device, sample.reachable(), sample.latencyMs(), sample.packetLossPercent());
        this.cpuPercent = sample.cpuPercent(); this.memoryPercent = sample.memoryPercent();
        this.networkInMbps = sample.networkInMbps(); this.networkOutMbps = sample.networkOutMbps();
        this.dataSource = sample.dataSource(); this.collectedAt = sample.collectedAt();
        this.observationDetails=sample.observationDetails();this.collectionGapSeconds=sample.collectionGapSeconds();this.consecutiveFailures=device.getConsecutiveFailures();
        this.collectionError = sample.collectionError(); this.probeRecorded = sample.dataSource() == CollectionMode.PING;
    }
    public Double getCpuPercent() { return cpuPercent; }
    public Double getMemoryPercent() { return memoryPercent; }
    public Double getNetworkInMbps() { return networkInMbps; }
    public Double getNetworkOutMbps() { return networkOutMbps; }
    public CollectionMode getDataSource() { return dataSource; }

    protected DeviceMetric() {
    }

    public DeviceMetric(
            Device device,
            boolean reachable,
            Long latencyMs,
            Double packetLossPercent
    ) {
        this.device = device;
        this.reachable = reachable;
        this.latencyMs = latencyMs;
        this.packetLossPercent = packetLossPercent;
        this.collectedAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public Device getDevice() {
        return device;
    }

    public boolean isReachable() {
        return reachable;
    }

    public Long getLatencyMs() {
        return latencyMs;
    }

    public LocalDateTime getCollectedAt() {
        return collectedAt;
    }

    public Double getPacketLossPercent() {
        return packetLossPercent;
    }

}