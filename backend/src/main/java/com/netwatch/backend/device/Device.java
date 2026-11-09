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

    // 기존 PostgreSQL 행은 기본값으로 실제 Ping 모드를 유지한다.
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @org.hibernate.annotations.ColumnDefault("'PING'")
    private CollectionMode collectionMode = CollectionMode.PING;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @org.hibernate.annotations.ColumnDefault("'NORMAL'")
    private SimulationScenario simulationScenario = SimulationScenario.NORMAL;

    @Column(nullable = false)
    @org.hibernate.annotations.ColumnDefault("false")
    private boolean deleted = false;

    private LocalDateTime lastRespondedAt;
    private LocalDateTime monitoringStartedAt;
    @Column(unique=true,length=40) private String localBinding;
    private LocalDateTime lastObservedAt;
    @Column(nullable=false) @org.hibernate.annotations.ColumnDefault("0") private int consecutiveFailures;
    public String getLocalBinding(){return localBinding;}
    public LocalDateTime getLastObservedAt(){return lastObservedAt;}
    public int getConsecutiveFailures(){return consecutiveFailures;}
    public void bindLocal(String key){localBinding=key;}
    public void resetProbeStreak(){consecutiveFailures=0;}
    public void recordObservation(boolean reachable,boolean valid,LocalDateTime time){lastObservedAt=time;consecutiveFailures=valid&&!reachable?consecutiveFailures+1:0;}
    public void moveLocalAddress(String ip){configure(name,type,ip,hostname,snmpEnabled,collectionMode,simulationScenario);}

    public LocalDateTime getMonitoringStartedAt() { return monitoringStartedAt; }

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
        monitoringStartedAt = now;
        updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    public CollectionMode getCollectionMode() { return collectionMode; }
    public SimulationScenario getSimulationScenario() { return simulationScenario; }
    public LocalDateTime getLastRespondedAt() { return lastRespondedAt; }
    public void recordResponse(LocalDateTime time) { lastRespondedAt = time; }
    public boolean isDeleted(){return deleted;}
    public void archive() { deleted = true; }

    public void configure(String name, DeviceType type, String ipAddress, String hostname,
                          boolean snmpEnabled, CollectionMode mode, SimulationScenario scenario) {
        if (!this.ipAddress.equals(ipAddress) || this.collectionMode != mode
                || this.simulationScenario != scenario) {
            status = DeviceStatus.UNKNOWN;
            lastRespondedAt = null;
            monitoringStartedAt = LocalDateTime.now();
            consecutiveFailures=0;lastObservedAt=null;
        }
        this.name = name;
        this.type = type;
        this.ipAddress = ipAddress;
        this.hostname = hostname;
        this.snmpEnabled = snmpEnabled;
        this.collectionMode = mode;
        this.simulationScenario = scenario;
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

    public void setSnmpEnabled(boolean enabled) { this.snmpEnabled = enabled; }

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