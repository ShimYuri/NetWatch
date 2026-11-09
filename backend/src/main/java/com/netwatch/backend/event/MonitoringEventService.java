package com.netwatch.backend.event;

import com.netwatch.backend.device.*;
import com.netwatch.backend.event.dto.MonitoringEventResponse;
import com.netwatch.backend.websocket.MonitoringEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDateTime;
import java.util.*;

@Service
public class MonitoringEventService {
    private final MonitoringEventRepository repository;
    private final MonitoringEventPublisher publisher;
    private final DeviceRepository devices;
    private final com.netwatch.backend.monitoring.MonitoringPolicy policy;
    public MonitoringEventService(MonitoringEventRepository repository, MonitoringEventPublisher publisher, DeviceRepository devices, com.netwatch.backend.monitoring.MonitoringPolicy policy) {
        this.policy=policy; this.repository = repository; this.publisher = publisher; this.devices = devices;
    }

    @Transactional
    public void reconcile(Device device, EventType type, EventSeverity severity, String message) {
        var active = repository.findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(device, type, MonitoringEventStatus.ACTIVE);
        if (severity == null) {
            active.ifPresent(this::recover);
        } else if (active.isEmpty()) {
            publisher.publishMonitoringEvent(repository.saveAndFlush(new MonitoringEvent(device, type, severity, message)));
        } else if (active.get().getSeverity() != severity) {
            // 같은 이상이 지속되면 새 Alert 대신 동일 이벤트의 심각도만 갱신한다.
            active.get().updateSeverity(severity, message);
            publisher.publishMonitoringEvent(active.get());
        }
    }
    @Transactional(readOnly = true)
    public boolean hasActiveDeviceDown(Device device) {
        return repository.findFirstByDeviceAndEventTypeAndEventStatusOrderByStartedAtDesc(
                device, EventType.DEVICE_DOWN, MonitoringEventStatus.ACTIVE).isPresent();
    }
    private void recover(MonitoringEvent event) {
        event.recover(LocalDateTime.now());
        publisher.publishMonitoringEvent(event);
    }
    @Transactional
    public void recoverAll(Device device) {
        repository.findByDeviceAndEventStatus(device, MonitoringEventStatus.ACTIVE).forEach(this::recover);
    }
    @Transactional
    public void recordStatusChange(Device device, DeviceStatus before, DeviceStatus after) {
        MonitoringEvent event = new MonitoringEvent(device, EventType.STATUS_CHANGED, EventSeverity.INFO,
                device.getName() + ": " + before + " → " + after);
        event.recover(LocalDateTime.now());
        publisher.publishMonitoringEvent(repository.saveAndFlush(event));
    }
    @Transactional(readOnly = true)
    public List<MonitoringEventResponse> getRecentEvents() { return query(null, null, null, false); }
    @Transactional(readOnly = true)
    public List<MonitoringEventResponse> getRecentEventsByDevice(Long deviceId) {
        if (devices.findByIdAndDeletedFalse(deviceId).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "장비를 찾을 수 없습니다.");
        return query(deviceId, null, null, false);
    }
    @Transactional(readOnly = true)
    public List<MonitoringEventResponse> query(Long deviceId, EventSeverity severity, MonitoringEventStatus status, boolean alertsOnly) {
        // 보관한 샘플·삭제 장비의 Alert는 실제 관제 통계에 섞지 않는다. 원본 이력은 DB에 유지한다.
        Specification<MonitoringEvent> spec = (root, query, cb) -> cb.isFalse(root.get("device").get("deleted"));
        if(!policy.developmentFixtures())spec=spec.and((root,query,cb)->cb.and(cb.notEqual(root.get("dataSource"),CollectionMode.SIMULATION),cb.notEqual(root.get("device").get("collectionMode"),CollectionMode.SIMULATION)));
        if (deviceId != null) spec = spec.and((root, query, cb) -> cb.equal(root.get("device").get("id"), deviceId));
        if (severity != null) spec = spec.and((root, query, cb) -> cb.equal(root.get("severity"), severity));
        if (status != null) spec = spec.and((root, query, cb) -> cb.equal(root.get("eventStatus"), status));
        if (alertsOnly) spec = spec.and((root, query, cb) -> cb.notEqual(root.get("eventType"), EventType.STATUS_CHANGED));
        return repository.findAll(spec, PageRequest.of(0, 100, Sort.by(Sort.Direction.DESC, "startedAt", "id")))
                .stream().map(MonitoringEventResponse::from).toList();
    }
}
