package com.netwatch.backend.device.dto;

import com.netwatch.backend.device.*;
import jakarta.validation.constraints.*;

public record DeviceRequest(
        @NotBlank(message = "장비명을 입력해 주세요.") @Size(max = 100) String name,
        @NotNull(message = "장비 종류를 선택해 주세요.") DeviceType type,
        @NotBlank(message = "IP 주소를 입력해 주세요.")
        @Pattern(regexp = "(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])",
                message = "올바른 IPv4 주소를 입력해 주세요.") String ipAddress,
        @Size(max = 253) String hostname,
        boolean snmpEnabled,
        @NotNull(message = "수집 모드를 선택해 주세요.") CollectionMode collectionMode,
        @NotNull(message = "시나리오를 선택해 주세요.") SimulationScenario simulationScenario
) {}
