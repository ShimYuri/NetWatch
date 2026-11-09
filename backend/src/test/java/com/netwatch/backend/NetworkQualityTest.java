package com.netwatch.backend;
import com.netwatch.backend.device.*;
import com.netwatch.backend.metric.*;
import com.netwatch.backend.monitoring.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest @ActiveProfiles("test")
class NetworkQualityTest {
    @MockitoBean PingCollector ping;
    @Autowired DeviceRepository devices;
    @Autowired DeviceMonitoringService monitoring;
    @Autowired NetworkQualityService quality;
    @Autowired DeviceMetricService metrics;
    @Test void usesActualProbeCountsAndExcludesCollectorErrors() {
        var d=devices.saveAndFlush(new Device("quality",DeviceType.SERVER,"192.0.2.211",null,false));
        when(ping.ping(d.getIpAddress())).thenReturn(new PingResult(true,10L),new PingResult(true,30L),new PingResult(false,null),PingResult.error("EXECUTION_ERROR"));
        for(int n=0;n<4;n++) monitoring.monitorDevice(d.getId());
        var result=quality.getQuality(d.getId(),15);
        assertEquals(4,result.attempts());assertEquals(3,result.sampleCount());assertEquals(1,result.collectionErrorCount());
        assertEquals(2,result.successCount());assertEquals(1,result.failureCount());assertEquals(20.0,result.averageLatencyMs());
        assertEquals(10L,result.minLatencyMs());assertEquals(30L,result.maxLatencyMs());assertEquals(200.0/3,result.availabilityPercent(),0.001);
    }
    @Test void noMeasurementsReturnNullAndAddressChangesStartANewWindow() {
        var d=devices.saveAndFlush(new Device("empty quality",DeviceType.SERVER,"192.0.2.212",null,false));
        assertNull(quality.getQuality(d.getId(),15).availabilityPercent());assertNull(quality.getQuality(d.getId(),15).averageLatencyMs());
        when(ping.ping(d.getIpAddress())).thenReturn(new PingResult(true,9L)); monitoring.monitorDevice(d.getId());
        d=devices.findById(d.getId()).orElseThrow();d.configure(d.getName(),d.getType(),"192.0.2.213",null,false,CollectionMode.PING,SimulationScenario.NORMAL);devices.saveAndFlush(d);
        assertEquals(0,quality.getQuality(d.getId(),15).sampleCount()); assertTrue(metrics.getRecentMetrics(d.getId()).isEmpty());
    }
    @Test void validatesWindowAndMissingDevice() {
        assertThrows(ResponseStatusException.class,()->quality.getQuality(999999L,15));
        assertThrows(ResponseStatusException.class,()->quality.getQuality(1L,0));
        assertThrows(ResponseStatusException.class,()->quality.getQuality(1L,1441));
    }
}
