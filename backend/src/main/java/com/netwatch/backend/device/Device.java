package com.netwatch.backend.device;

import jakarta.persistence.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "devices")
public class Device {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private DeviceType type;

    @Column(name = "ip_address", nullable = false, unique = true)
    private String ipAddress;

    private String hostname;

    @Column(name = "snmp_enabled", nullable = false)
    private boolean snmpEnabled = false;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private DeviceStatus status = DeviceStatus.UNKNOWN;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    protected Device() {
    }

    public Device(
            String name,
            DeviceType type,
            String ipAddress,
            String hostname,
            boolean snmpEnabled
    ) {
        this.name = name;
        this.type = type;
        this.ipAddress = ipAddress;
        this.hostname = hostname;
        this.snmpEnabled = snmpEnabled;
        this.status = DeviceStatus.UNKNOWN;
    }

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public DeviceType getType() {
        return type;
    }

    public String getIpAddress() {
        return ipAddress;
    }

    public String getHostname() {
        return hostname;
    }

    public boolean isSnmpEnabled() {
        return snmpEnabled;
    }

    public DeviceStatus getStatus() {
        return status;
    }

    public void updateStatus(DeviceStatus deviceStatus) {
        this.status = deviceStatus;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }
}