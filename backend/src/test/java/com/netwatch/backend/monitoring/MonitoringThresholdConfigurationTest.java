package com.netwatch.backend.monitoring;

import com.netwatch.backend.device.Device;
import com.netwatch.backend.device.DeviceStatus;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.MapPropertySource;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MonitoringThresholdConfigurationTest {
    @Test
    void appliesAnExternalOfflineThreshold() {
        // 실제 Spring 프로퍼티 바인딩으로 기본값을 덮어쓸 수 있는지 확인한다.
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource(
                    "threshold-test", Map.of("netwatch.monitoring.offline-failures", "1")));
            context.register(DeviceStatusEvaluator.class);
            context.refresh();
            Device device = device(1L);

            assertEquals(DeviceStatus.OFFLINE, context.getBean(DeviceStatusEvaluator.class)
                    .evaluateStatus(device, new PingResult(false, null), new PacketLossResult(100, 10)));
        }
    }

    @Test
    void forgetClearsPreviousFailureCounts() {
        DeviceStatusEvaluator evaluator = new DeviceStatusEvaluator();
        Device device = device(2L);
        PingResult failed = new PingResult(false, null);
        PacketLossResult loss = new PacketLossResult(100, 10);

        evaluator.evaluateStatus(device, failed, loss);
        evaluator.evaluateStatus(device, failed, loss);
        evaluator.forget(2L);
        assertEquals(DeviceStatus.ONLINE, evaluator.evaluateStatus(device, failed, loss));
        assertEquals(DeviceStatus.ONLINE, evaluator.evaluateStatus(device, failed, loss));
        assertEquals(DeviceStatus.OFFLINE, evaluator.evaluateStatus(device, failed, loss));
    }

    private Device device(Long id) {
        Device device = mock(Device.class);
        when(device.getId()).thenReturn(id);
        when(device.getStatus()).thenReturn(DeviceStatus.ONLINE);
        return device;
    }
}
