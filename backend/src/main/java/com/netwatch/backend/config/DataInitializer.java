package com.netwatch.backend.config;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceRepository;
import com.netwatch.backend.device.DeviceType;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class DataInitializer {

    @Bean
    CommandLineRunner initDevices(DeviceRepository deviceRepository) {
        return args -> {

            if (deviceRepository.count() > 0) {
                return;
            }

            Device router = new Device(
                    "R1",
                    DeviceType.ROUTER,
                    "192.168.0.1",
                    "router-01",
                    false
            );

            Device switch1 = new Device(
                    "SW1",
                    DeviceType.SWITCH,
                    "192.168.0.10",
                    "switch-01",
                    false
            );

            Device switch2 = new Device(
                    "SW2",
                    DeviceType.SWITCH,
                    "192.168.0.11",
                    "switch-02",
                    false
            );

            Device server = new Device(
                    "SERVER01",
                    DeviceType.SERVER,
                    "192.168.0.20",
                    "server-01",
                    false
            );

            deviceRepository.save(router);
            deviceRepository.save(switch1);
            deviceRepository.save(switch2);
            deviceRepository.save(server);
        };
    }
}