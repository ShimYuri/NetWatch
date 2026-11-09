package com.netwatch.backend.config;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceRepository;
import com.netwatch.backend.device.DeviceType;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

@Configuration
@ConditionalOnProperty(name = "netwatch.seed.enabled", havingValue = "true", matchIfMissing = false)
public class DataInitializer {

    @Bean
    CommandLineRunner initDevices(DeviceRepository deviceRepository) {
        return args -> {

            if (deviceRepository.count() > 0) {
                return;
            }

            Device mainRouter = new Device(
                    "Main Router",
                    DeviceType.ROUTER,
                    "192.168.0.1",
                    "main-router",
                    false
            );

            Device coreSwitch = new Device(
                    "Core Switch",
                    DeviceType.SWITCH,
                    "192.168.0.10",
                    "core-switch",
                    false
            );

            Device accessSwitch = new Device(
                    "Access Switch",
                    DeviceType.SWITCH,
                    "192.168.0.11",
                    "access-switch",
                    false
            );

            Device monitoringServer = new Device(
                    "Monitoring Server",
                    DeviceType.SERVER,
                    "192.168.0.20",
                    "monitoring-server",
                    false
            );

            deviceRepository.save(mainRouter);
            deviceRepository.save(coreSwitch);
            deviceRepository.save(accessSwitch);
            deviceRepository.save(monitoringServer);
        };
    }
}