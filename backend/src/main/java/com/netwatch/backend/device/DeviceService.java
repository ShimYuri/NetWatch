package com.netwatch.backend.device;

import com.netwatch.backend.device.dto.*;
import com.netwatch.backend.event.MonitoringEventService;
import com.netwatch.backend.monitoring.*;
import com.netwatch.backend.websocket.CommittedMessagePublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@Service
@Transactional(readOnly = true)
public class DeviceService {
    private final DeviceRepository repository;
    private final MonitoringPolicy policy;
    private final CommittedMessagePublisher publisher;
    private final MonitoringEventService events;
    private final DeviceStatusEvaluator evaluator;
    private final DevicePacketLossTracker lossTracker;

    public DeviceService(DeviceRepository repository, CommittedMessagePublisher publisher,
                         MonitoringEventService events, DeviceStatusEvaluator evaluator,
                         DevicePacketLossTracker lossTracker, MonitoringPolicy policy) {
        this.policy=policy;
        this.repository = repository; this.publisher = publisher; this.events = events;
        this.evaluator = evaluator; this.lossTracker = lossTracker;
    }

    public List<DeviceResponse> getDevices() {
        return repository.findAllByDeletedFalseOrderByIdAsc().stream().filter(policy::visible).map(DeviceResponse::from).toList();
    }
    public DeviceResponse getDevice(Long id) { return DeviceResponse.from(requireDevice(id)); }
    public Device requireDevice(Long id) {
        return repository.findByIdAndDeletedFalse(id).filter(policy::visible).orElseThrow(DeviceService::notFound);
    }
    private Device lockDevice(Long id) {
        return repository.findActiveForUpdate(id).orElseThrow(DeviceService::notFound);
    }
    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "장비를 찾을 수 없습니다.");
    }

    @Transactional
    public DeviceResponse create(DeviceRequest request) {
        if(request.collectionMode()==CollectionMode.LOCAL_INTERFACE)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"로컬 PC는 네트워크 정보에서 등록하세요.");
        checkDuplicate(request.ipAddress(), null);
        Device device = new Device(request.name().trim(), request.type(), request.ipAddress(),
                request.hostname(), request.snmpEnabled());
        configure(device, request);
        repository.saveAndFlush(device);
        notifyInventory(device.getId(), "CREATED");
        return DeviceResponse.from(device);
    }

    @Transactional
    public DeviceResponse update(Long id, DeviceRequest request) {
        Device device = lockDevice(id);
        if(device.getLocalBinding()!=null && (!device.getIpAddress().equals(request.ipAddress())||device.getCollectionMode()!=request.collectionMode()||device.getType()!=request.type()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"로컬 관제의 IP·종류·수집 방식은 네트워크 정보에서 확인하세요.");
        checkDuplicate(request.ipAddress(), id);
        boolean collectionChanged = !device.getIpAddress().equals(request.ipAddress())
                || device.getCollectionMode() != request.collectionMode()
                || device.getSimulationScenario() != request.simulationScenario();
        if (collectionChanged) {
            events.recoverAll(device);
            evaluator.forget(id);
            lossTracker.forget(id);
        }
        configure(device, request);
        repository.flush();
        notifyInventory(id, "UPDATED");
        return DeviceResponse.from(device);
    }

    @Transactional
    public void delete(Long id) {
        Device device = lockDevice(id);
        events.recoverAll(device);
        // 지표와 이벤트 이력을 보존하는 논리 삭제. 기존 DB 행을 제거하지 않는다.
        device.archive();
        evaluator.forget(id);
        lossTracker.forget(id);
        notifyInventory(id, "DELETED");
    }
    private void configure(Device device, DeviceRequest r) {
        if(r.collectionMode()==CollectionMode.LOCAL_INTERFACE && !"LOCAL_HOST".equals(device.getLocalBinding()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"원격 장비에 로컬 수집 모드를 지정할 수 없습니다.");
        if(r.collectionMode()==CollectionMode.SIMULATION&&!policy.developmentFixtures()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"운영 환경에서는 시뮬레이션 장비를 등록할 수 없습니다.");
        device.configure(r.name().trim(), r.type(), r.ipAddress(),
                r.hostname() == null || r.hostname().isBlank() ? null : r.hostname().trim(),
                r.snmpEnabled(), r.collectionMode(), r.simulationScenario());
    }
    private void checkDuplicate(String ip, Long id) {
        if (id == null ? repository.existsByIpAddress(ip) : repository.existsByIpAddressAndIdNot(ip, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "이미 등록된 IP 주소입니다. 보관된 장비의 IP도 중복 사용할 수 없습니다.");
        }
    }
    private void notifyInventory(Long id, String action) {
        publisher.send("/topic/inventory", Map.of("deviceId", id, "action", action));
    }
}
