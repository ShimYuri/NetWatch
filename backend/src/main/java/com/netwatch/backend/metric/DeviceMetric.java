package com.netwatch.backend.metric;

import com.netwatch.backend.device.Device;
import jakarta.persistence.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "metric_history")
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