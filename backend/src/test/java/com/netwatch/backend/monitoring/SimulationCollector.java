package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.*;
import org.springframework.stereotype.Component;
import java.time.LocalDateTime;

@Component
public class SimulationCollector implements DevelopmentMetricCollector {
    public MonitoringSample collect(Device device) {
        double wave = Math.sin(System.currentTimeMillis() / 6000.0 + device.getId());
        boolean reachable = device.getSimulationScenario() != SimulationScenario.DOWN;
        double cpu = switch (device.getSimulationScenario()) {
            case NORMAL -> 36 + wave * 12;
            case WARNING -> 84 + wave;
            case CRITICAL -> 94 + wave;
            case DOWN -> 0;
        };
        return new MonitoringSample(reachable, reachable ? 8L + Math.round(Math.abs(wave) * 6) : null,
                reachable ? 0.0 : 100.0, reachable ? cpu : null, reachable ? 48 + wave * 9 : null,
                reachable ? 12 + wave * 4 : null, reachable ? 7 + wave * 2 : null,
                CollectionMode.SIMULATION, LocalDateTime.now());
    }
}
