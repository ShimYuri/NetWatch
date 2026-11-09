package com.netwatch.backend.diagnostics;

import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import com.netwatch.backend.monitoring.PingResult;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import java.net.*;
import java.net.http.*;
import java.time.Instant;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={"netwatch.diagnostics.check-timeout-ms=300","netwatch.diagnostics.total-timeout-ms=1500","netwatch.diagnostics.cooldown-ms=1000"})
@ActiveProfiles("test")
class DiagnosticsIntegrationTest {
    @Value("${local.server.port}") int port;
    @MockitoBean NetworkProbe probe;
    @Autowired DiagnosticsService service;
    @Autowired DiagnosticProperties config;
    @Autowired DiagnosticStore store;
    @Autowired DiagnosticRepository repository;
    final HttpClient client=HttpClient.newHttpClient();
    HttpResponse<String> request(String method,String path,String body)throws Exception{return client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/diagnostics"+path)).header("Content-Type","application/json").method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());}
    @BeforeEach void setup()throws Exception{
        ReflectionTestUtils.setField(service,"lastStartedNanos",0L);
        config.setTotalTimeoutMs(1500);config.setCheckTimeoutMs(300);
        when(probe.interfaces(anyInt())).thenReturn(new Interfaces(List.of(new Adapter(5,"Mock Ethernet",true,false,List.of("192.0.2.5/24"))),new Route(5,"192.0.2.1",25),"Mock route"));
        when(probe.ping(anyString())).thenReturn(new PingResult(true,2L));
        when(probe.tcp(anyString(),anyInt(),anyInt())).thenReturn(5L);
        when(probe.dns(anyString(),anyInt())).thenReturn(List.of("203.0.113.1"));
    }
    DiagnosticResponse done(long id)throws Exception{for(int i=0;i<200;i++){var s=store.get(id);if(s.state()!=RunState.RUNNING)return s;Thread.sleep(25);}throw new AssertionError("진단 완료 시간 초과");}
    @Test void apiRequiresConsentPersistsAndReturnsEveryCheck()throws Exception{
        assertEquals(400,request("POST","","{\"approved\":false}").statusCode());
        assertEquals(400,request("POST","","{}").statusCode());
        assertEquals(400,request("POST","","{broken").statusCode());
        assertEquals(404,request("GET","/999999",null).statusCode());
        assertEquals(400,request("GET","?before=0",null).statusCode());
        assertTrue(request("GET","/config",null).body().contains("1.1.1.1"));
        var response=request("POST","","{\"approved\":true}");assertEquals(202,response.statusCode(),response.body());
        var location=response.headers().firstValue("Location").orElseThrow();long id=Long.parseLong(location.substring(location.lastIndexOf('/')+1));
        var result=done(id);assertEquals(RunState.COMPLETED,result.state());assertEquals(OverallStatus.HEALTHY,result.overallStatus());
        assertEquals(6,result.checks().size());assertTrue(result.checks().stream().anyMatch(c->c.checkType()==CheckType.EXTERNAL_ICMP&&c.status()==CheckStatus.SKIPPED));
        assertTrue(result.checks().stream().allMatch(c->c.startedAt()!=null&&c.completedAt()!=null));
        assertEquals(200,request("GET","/"+id+"/checks",null).statusCode());
        assertTrue(request("GET","",null).body().contains("BACKEND_HOST_IPV4"));
        assertEquals(429,request("POST","","{\"approved\":true}").statusCode());
        verify(probe,times(1)).tcp("1.1.1.1",443,300);verify(probe,times(1)).ping("192.0.2.1");
    }
    @Test void errorsPreserveEarlierResultsAndDoNotClaimNetworkFailure()throws Exception{
        when(probe.dns(anyString(),anyInt())).thenThrow(new IllegalStateException("mock failure"));
        var result=done(service.start().id());assertEquals(OverallStatus.INCONCLUSIVE,result.overallStatus());
        assertTrue(result.checks().stream().anyMatch(c->c.checkType()==CheckType.EXTERNAL_TCP&&c.status()==CheckStatus.PASS));
        assertTrue(result.checks().stream().anyMatch(c->c.checkType()==CheckType.DNS&&c.status()==CheckStatus.UNKNOWN&&c.errorCode().equals("CHECK_ERROR")));
    }
    @Test void concurrentRequestsRejectedAndTimeoutIsBounded()throws Exception{
        when(probe.interfaces(anyInt())).thenAnswer(invocation->{Thread.sleep(2000);return null;});
        var started=service.start();assertEquals(409,request("POST","","{\"approved\":true}").statusCode());
        var result=done(started.id());assertNotEquals(RunState.RUNNING,result.state());
        assertTrue(result.checks().stream().anyMatch(c->"CHECK_TIMEOUT".equals(c.errorCode())));
        assertTrue(java.time.Duration.between(result.startedAt(),result.completedAt()).toMillis()<2500);
    }
    @Test void interruptedSessionKeepsCompletedChecksAndExpiresAfterRestart(){
        var id=store.create(1000).id();store.append(id,new CheckResult(CheckType.INTERFACES,"Mock",CheckStatus.PASS,null,"완료",null,"자료",Instant.now(),Instant.now()));
        var entity=repository.findById(id).orElseThrow();entity.deadlineAt=Instant.now().minusSeconds(10);repository.saveAndFlush(entity);store.expire();
        var result=store.get(id);assertEquals(RunState.INTERRUPTED,result.state());assertEquals(6,result.checks().size());assertEquals(CheckStatus.PASS,result.checks().getFirst().status());assertEquals(OverallStatus.INCONCLUSIVE,result.overallStatus());
    }
    @Test void tcpFailureAndDnsFailureAreObservations()throws Exception{
        when(probe.tcp(anyString(),anyInt(),anyInt())).thenThrow(new SocketTimeoutException());
        when(probe.dns(anyString(),anyInt())).thenThrow(new UnknownHostException());
        var result=done(service.start().id());assertEquals(OverallStatus.ATTENTION,result.overallStatus());
        assertTrue(result.findings().stream().anyMatch(f->f.category().equals("EXTERNAL_PATH")));
        assertTrue(result.findings().stream().anyMatch(f->f.category().equals("NAME_RESOLUTION")));
    }
    @Test void gatewayMissingDoesNotInventAnAddress()throws Exception{
        when(probe.interfaces(anyInt())).thenReturn(new Interfaces(List.of(new Adapter(1,"VPN",true,true,List.of("192.0.2.2/24"))),null,"route unknown"));
        var result=done(service.start().id());assertEquals(OverallStatus.INCONCLUSIVE,result.overallStatus());
        verify(probe,never()).ping(anyString());
        assertTrue(result.checks().stream().anyMatch(c->c.checkType()==CheckType.GATEWAY&&c.status()==CheckStatus.UNKNOWN));
    }

    @Test void totalDeadlineStopsLaterChecksAndKeepsCompletedOnes()throws Exception{
        config.setTotalTimeoutMs(1000);config.setCheckTimeoutMs(800);
        when(probe.ping(anyString())).thenAnswer(i->{Thread.sleep(600);return new PingResult(true,2L);});
        when(probe.tcp(anyString(),anyInt(),anyInt())).thenAnswer(i->{Thread.sleep(900);return 3L;});
        var result=done(service.start().id());
        assertEquals(RunState.INTERRUPTED,result.state());
        assertEquals(6,result.checks().size());
        assertEquals(CheckStatus.PASS,result.checks().getFirst().status());
        assertTrue(result.checks().stream().anyMatch(c->c.checkType()==CheckType.DNS&&c.status()==CheckStatus.SKIPPED));
        assertTrue(java.time.Duration.between(result.startedAt(),result.completedAt()).toMillis()<2000);
    }
    @Test void gatewayCollectorErrorIsUnknownAndOtherChecksContinue()throws Exception{
        when(probe.ping(anyString())).thenReturn(PingResult.error("EXECUTION_ERROR"));
        var result=done(service.start().id());
        assertTrue(result.checks().stream().anyMatch(c->c.checkType()==CheckType.GATEWAY&&c.status()==CheckStatus.UNKNOWN));
        assertTrue(result.checks().stream().anyMatch(c->c.checkType()==CheckType.DNS&&c.status()==CheckStatus.PASS));
        assertFalse(result.findings().stream().anyMatch(f->f.category().equals("GATEWAY")));
    }
}
