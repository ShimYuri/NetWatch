package com.netwatch.backend.localnetwork;
import com.netwatch.backend.device.*;
import com.netwatch.backend.metric.*;
import com.netwatch.backend.monitoring.*;
import com.netwatch.backend.event.*;
import com.netwatch.backend.diagnostics.*;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import java.time.LocalDateTime;
import java.util.List;
import java.net.*;
import java.net.http.*;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties="spring.datasource.url=jdbc:h2:mem:local-network-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class LocalNetworkIntegrationTest {
    @Value("${local.server.port}") int port;
    @MockitoBean NetworkProbe probe;@MockitoBean PingCollector ping;
    @Autowired LocalNetworkInventory inventory;@Autowired LocalNetworkRegistration registration;
    @Autowired DeviceRepository devices;@Autowired DeviceMetricRepository metrics;@Autowired MonitoringEventRepository events;
    @Autowired DeviceMonitoringService monitoring;@Autowired DeviceStatusEvaluator evaluator;@Autowired MonitoringEventService eventService;
    @Autowired DeviceMetricService metricService;
    @Autowired NetworkQualityService quality;@Autowired MonitoringDiagnosticEvidence evidence;
    Interfaces network(String ip,String gateway){return new Interfaces(List.of(new Adapter(12,"Mock Ethernet",true,false,List.of(ip+"/24"),"ETHERNET")),gateway==null?null:new Route(12,gateway,25),"Mock default route");}
    void observed(Interfaces n)throws Exception{ReflectionTestUtils.setField(inventory,"cached",null);doReturn(n).when(probe).interfaces(anyInt());}
    @BeforeEach void setup()throws Exception{
        metrics.deleteAll();events.deleteAll();devices.deleteAll();
        observed(network("192.0.2.102","192.0.2.1"));
        when(ping.ping(anyString())).thenReturn(new PingResult(true,4L));
    }
    Device local(){return devices.findByLocalBindingAndDeletedFalse("LOCAL_HOST").orElseThrow();}
    Device gateway(){return devices.findByLocalBindingAndDeletedFalse("PRIMARY_GATEWAY").orElseThrow();}
    void register(){registration.register("192.0.2.1",false);}
    @Test void registrationReusesExistingRouterAndIsIdempotent(){
        var d=devices.saveAndFlush(new Device("Owned router",DeviceType.SERVER,"192.0.2.1",null,false));
        register();register();assertEquals(2,devices.count());assertEquals(d.getId(),gateway().getId());
        assertEquals(DeviceType.ROUTER,gateway().getType());assertEquals(DeviceType.COMPUTER,local().getType());assertEquals(CollectionMode.LOCAL_INTERFACE,local().getCollectionMode());
    }
    @Test void localPcUsesInterfaceWithoutSelfPingAndStoresNoFakeMetrics(){
        register();long id=local().getId();monitoring.monitorDevice(id);
        verify(ping,never()).ping(anyString());var m=metrics.findFirstByDevice_IdOrderByCollectedAtDesc(id).orElseThrow();
        assertEquals(CollectionMode.LOCAL_INTERFACE,m.getDataSource());assertTrue(m.isReachable());assertNull(m.getLatencyMs());assertNull(m.getPacketLossPercent());assertNull(m.getCpuPercent());assertNull(m.getNetworkInMbps());
        assertTrue(m.getObservationDetails().contains("source=REAL/LOCAL_INTERFACE"));assertEquals(DeviceStatus.ONLINE,local().getStatus());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->quality.getQuality(id,15));
    }
    @Test void dhcpChangeKeepsIdAndOldMetricsButBeginsANewSession()throws Exception{
        register();long id=local().getId();monitoring.monitorDevice(id);
        observed(network("192.0.2.103","192.0.2.1"));monitoring.monitorDevice(id);
        assertEquals(id,local().getId());assertEquals("192.0.2.103",local().getIpAddress());assertEquals(2,metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(id).size());
        assertEquals(1,metricService.getRecentMetrics(id).size(),"DHCP 변경 직후 첫 표본이 새 세션에서 즉시 조회돼야 함");
    }
    @Test void changedGatewayNeverPingsOldTargetOrSilentlyRebinds()throws Exception{
        register();long id=gateway().getId();observed(network("192.0.2.102","192.0.2.254"));monitoring.monitorDevice(id);
        verify(ping,never()).ping(anyString());assertEquals("192.0.2.1",gateway().getIpAddress());
        assertEquals("GATEWAY_MAPPING_CHANGED",metrics.findFirstByDevice_IdOrderByCollectedAtDesc(id).orElseThrow().getCollectionError());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->registration.register("192.0.2.254",false));
        registration.register("192.0.2.254",true);assertEquals(id,gateway().getId());assertEquals("192.0.2.254",gateway().getIpAddress());
    }
    @Test void disconnectedInterfaceAndRecoveryCreateDeduplicatedEvents()throws Exception{
        register();long id=local().getId();observed(new Interfaces(List.of(new Adapter(12,"Ethernet",false,false,List.of(),"ETHERNET")),null,"link down"));
        for(int i=0;i<4;i++)monitoring.monitorDevice(id);assertEquals(DeviceStatus.OFFLINE,local().getStatus());
        var d=local();assertEquals(1,events.findByDeviceAndEventStatus(d,MonitoringEventStatus.ACTIVE).stream().filter(e->e.getEventType()==EventType.DEVICE_DOWN).count());
        observed(network("192.0.2.102","192.0.2.1"));monitoring.monitorDevice(id);assertEquals(DeviceStatus.OFFLINE,local().getStatus());monitoring.monitorDevice(id);assertEquals(DeviceStatus.ONLINE,local().getStatus());
        assertTrue(events.findByDeviceAndEventStatus(local(),MonitoringEventStatus.ACTIVE).isEmpty());
    }
    @Test void collectorErrorAndMissingRouteDoNotInventNetworkLoss()throws Exception{
        register();long id=local().getId();ReflectionTestUtils.setField(inventory,"cached",null);when(probe.interfaces(anyInt())).thenThrow(new java.io.IOException());monitoring.monitorDevice(id);
        assertEquals(DeviceStatus.COLLECTION_ERROR,local().getStatus());assertEquals(0,local().getConsecutiveFailures());
        observed(network("192.0.2.102",null));monitoring.monitorDevice(id);assertEquals(DeviceStatus.UNKNOWN,local().getStatus());assertNull(metrics.findFirstByDevice_IdOrderByCollectedAtDesc(id).orElseThrow().getPacketLossPercent());
    }
    @Test void collectionGapDoesNotBecomeSyntheticFailure(){
        register();long id=gateway().getId();var d=gateway();ReflectionTestUtils.setField(d,"lastObservedAt",LocalDateTime.now().minusMinutes(5));devices.saveAndFlush(d);
        when(ping.ping(anyString())).thenReturn(new PingResult(false,null));monitoring.monitorDevice(id);
        var metric=metrics.findFirstByDevice_IdOrderByCollectedAtDesc(id).orElseThrow();assertTrue(metric.getCollectionGapSeconds()>=299);assertEquals(1,gateway().getConsecutiveFailures());assertNotEquals(DeviceStatus.OFFLINE,gateway().getStatus());
    }
    @Test void archivedSampleEventsAndObservationsAreExcluded(){
        var d=devices.saveAndFlush(new Device("Core Switch",DeviceType.SWITCH,"192.0.2.10",null,false));
        eventService.reconcile(d,EventType.DEVICE_DOWN,EventSeverity.CRITICAL,"fixture");d.archive();devices.saveAndFlush(d);
        assertTrue(eventService.getRecentEvents().isEmpty());assertEquals(1,events.count());assertEquals(CheckStatus.SKIPPED,evidence.observe().status());
    }
    @Test void subnetMaskAndPrimaryInterfaceComeFromObservation(){var s=inventory.current();assertEquals("255.255.255.0",s.subnetMask());assertEquals("ETHERNET",s.interfaceKind());assertEquals("192.0.2.102",s.ipv4());assertEquals("0.0.0.0",LocalNetworkSnapshot.mask(0));assertEquals("255.255.255.255",LocalNetworkSnapshot.mask(32));}
    @Test void registrationRequiresExplicitConsentAndCurrentGateway()throws Exception{
        var client=HttpClient.newHttpClient();
        var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/local-network/register")).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString("{\"approved\":false,\"expectedGateway\":\"192.0.2.1\"}")).build();
        assertEquals(400,client.send(request,HttpResponse.BodyHandlers.ofString()).statusCode());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->registration.register("192.0.2.254",false));assertEquals(0,devices.count());
    }
}
