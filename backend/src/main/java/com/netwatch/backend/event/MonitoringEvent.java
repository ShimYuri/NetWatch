package com.netwatch.backend.event;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.CollectionMode;
import jakarta.persistence.*;

import java.time.Duration;
import java.time.LocalDateTime;

@Entity
@Table(name = "monitoring_events", indexes = @Index(name = "idx_event_device_time", columnList = "device_id,started_at"))
public class MonitoringEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "device_id", nullable = false)
    private Device device;

    @Enumerated(EnumType.STRING)
    @Column(name = "event_type", nullable = false)
    private EventType eventType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private EventSeverity severity;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private MonitoringEventStatus eventStatus;

    @Column(nullable = false)
    private String message;

    @Column(name = "started_at", nullable = false)
    private LocalDateTime startedAt;

    @Column(name = "recovered_at")
    private LocalDateTime recoveredAt;

    @Column(name = "duration_seconds")
    private Long durationSeconds;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @org.hibernate.annotations.ColumnDefault("'PING'")
    private CollectionMode dataSource = CollectionMode.PING;
    public CollectionMode getDataSource() { return dataSource; }
    public void updateSeverity(EventSeverity value, String text) { severity = value; message = text; }

    protected MonitoringEvent() {
    }

    public MonitoringEvent(
            Device device,
            EventType eventType,
            EventSeverity severity,
            String message
    ) {
        this.device = device;
        this.dataSource = device.getCollectionMode();
        this.eventType = eventType;
        this.severity = severity;
        this.message = message;
        this.eventStatus = MonitoringEventStatus.ACTIVE;
        this.startedAt = LocalDateTime.now();
    }

    public void recover(LocalDateTime recoveredAt) {
        this.recoveredAt = recoveredAt;
        this.durationSeconds =
                Duration.between(startedAt, recoveredAt).getSeconds();
        this.eventStatus = MonitoringEventStatus.RECOVERED;
    }

    public Long getId() {
        return id;
    }

    public Device getDevice() {
        return device;
    }

    public EventType getEventType() {
        return eventType;
    }

    public EventSeverity getSeverity() {
        return severity;
    }

    public MonitoringEventStatus getEventStatus() {
        return eventStatus;
    }

    public String getMessage() {
        return message;
    }

    public LocalDateTime getStartedAt() {
        return startedAt;
    }

    public LocalDateTime getRecoveredAt() {
        return recoveredAt;
    }

    public Long getDurationSeconds() {
        return durationSeconds;
    }
}