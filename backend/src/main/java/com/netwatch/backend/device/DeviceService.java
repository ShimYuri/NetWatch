package com.netwatch.backend.device;

import com.netwatch.backend.device.dto.DeviceResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class DeviceService {

    private final DeviceRepository deviceRepository;

    public DeviceService(DeviceRepository deviceRepository) {
        this.deviceRepository = deviceRepository;
    }

    public List<DeviceResponse> getDevices() {
        return deviceRepository.findAll()
                .stream()
                .map(DeviceResponse::from)
                .toList();
    }

    public DeviceResponse getDevice(Long id) {
        Device device = deviceRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "장비를 찾을 수 없습니다."
                ));

        return DeviceResponse.from(device);
    }
}