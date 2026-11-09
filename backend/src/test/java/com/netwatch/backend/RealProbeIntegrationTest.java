package com.netwatch.backend;

import com.netwatch.backend.device.*;
import com.netwatch.backend.event.*;
import com.netwatch.backend.metric.*;
import com.netwatch.backend.monitoring.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest
@ActiveProfiles("test")
class RealProbeIntegrationTest {
    @MockitoBean PingCollector ping;
    @Autowired DeviceRepository devices;
    @Autowired DeviceMetricRepository metrics;
    @Autowired MonitoringEventRepository events;
    @Autowired DeviceMonitoringService monitoring;

    @Test void realProbeLossDeduplicatesAndRecoveryRequiresTwoSuccesses() {
        Device d = devices.saveAndFlush(new Device("probe recovery", DeviceType.ROUTER, "192.0.2.201", null, false));
        when(ping.ping(d.getIpAddress())).thenReturn(new PingResult(true, 8L), new PingResult(false, null));
        monitoring.monitorDevice(d.getId());
        monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.ONLINE, devices.findById(d.getId()).orElseThrow().getStatus());
        monitoring.monitorDevice(d.getId()); monitoring.monitorDevice(d.getId()); monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.OFFLINE, devices.findById(d.getId()).orElseThrow().getStatus());
        assertEquals(1, events.findByDeviceAndEventStatus(d, MonitoringEventStatus.ACTIVE).stream().filter(e -> e.getEventType()==EventType.DEVICE_DOWN).count());
        when(ping.ping(d.getIpAddress())).thenReturn(new PingResult(true, 5L));
        monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.OFFLINE, devices.findById(d.getId()).orElseThrow().getStatus());
        monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.ONLINE, devices.findById(d.getId()).orElseThrow().getStatus());
        assertTrue(events.findByDeviceAndEventStatus(d, MonitoringEventStatus.ACTIVE).isEmpty());
        assertEquals(7, metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(d.getId()).size());
        var history=events.findAll().stream().filter(e -> e.getDevice().getId().equals(d.getId()) && e.getEventType()==EventType.DEVICE_DOWN).toList();
        assertEquals(1, history.size()); assertEquals(MonitoringEventStatus.RECOVERED, history.getFirst().getEventStatus());
    }
    @Test void collectorErrorsDoNotPrematurelyRecoverAnExistingOutage() {
        Device d=devices.saveAndFlush(new Device("recovery after error",DeviceType.ROUTER,"192.0.2.203",null,false));
        when(ping.ping(d.getIpAddress())).thenReturn(new PingResult(false,null));
        for(int n=0;n<3;n++) monitoring.monitorDevice(d.getId());
        when(ping.ping(d.getIpAddress())).thenReturn(PingResult.error("EXECUTION_ERROR"));
        monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.COLLECTION_ERROR,devices.findById(d.getId()).orElseThrow().getStatus());
        when(ping.ping(d.getIpAddress())).thenReturn(new PingResult(true,4L));
        monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.OFFLINE,devices.findById(d.getId()).orElseThrow().getStatus());
        assertEquals(1,events.findByDeviceAndEventStatus(d,MonitoringEventStatus.ACTIVE).stream().filter(e->e.getEventType()==EventType.DEVICE_DOWN).count());
        monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.ONLINE,devices.findById(d.getId()).orElseThrow().getStatus());
        assertTrue(events.findByDeviceAndEventStatus(d,MonitoringEventStatus.ACTIVE).isEmpty());
    }
    @Test void collectorFailureIsStoredSeparatelyAndExcludedFromLoss() {
        Device d=devices.saveAndFlush(new Device("probe error", DeviceType.SERVER, "192.0.2.202", null, false));
        when(ping.ping(d.getIpAddress())).thenReturn(PingResult.error("EXECUTION_ERROR"));
        for(int n=0;n<4;n++) monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.COLLECTION_ERROR, devices.findById(d.getId()).orElseThrow().getStatus());
        var active=events.findByDeviceAndEventStatus(d, MonitoringEventStatus.ACTIVE);
        assertEquals(1, active.size()); assertEquals(EventType.COLLECTION_ERROR,active.getFirst().getEventType());
        var sample=metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(d.getId()).getFirst();
        assertNull(sample.getPacketLossPercent()); assertNull(sample.getLatencyMs());
        assertEquals("EXECUTION_ERROR",sample.getCollectionError());
        when(ping.ping(d.getIpAddress())).thenReturn(new PingResult(true, 0L));
        monitoring.monitorDevice(d.getId());
        assertEquals(DeviceStatus.ONLINE,devices.findById(d.getId()).orElseThrow().getStatus());
        assertTrue(events.findByDeviceAndEventStatus(d, MonitoringEventStatus.ACTIVE).isEmpty());
        assertEquals(0.0,metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(d.getId()).getFirst().getPacketLossPercent());
    }
}
