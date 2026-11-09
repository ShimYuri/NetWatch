package com.netwatch.backend.diagnostics;

import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import jakarta.annotation.PreDestroy;
import org.slf4j.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.net.*;
import java.time.Instant;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

@Service
public class DiagnosticsService {
    private static final Logger log=LoggerFactory.getLogger(DiagnosticsService.class);
    private final NetworkProbe probe;private final DiagnosticProperties config;private final DiagnosticStore store;private final MonitoringDiagnosticEvidence monitoring;
    private final ExecutorService runner=Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"diagnostics-session");t.setDaemon(true);return t;});
    private final ThreadPoolExecutor checks=new ThreadPoolExecutor(1,1,0,TimeUnit.SECONDS,new SynchronousQueue<>(),r->{Thread t=new Thread(r,"diagnostics-check");t.setDaemon(true);return t;});
    private Long activeId;private long lastStartedNanos;private boolean closing;
    public DiagnosticsService(NetworkProbe probe,DiagnosticProperties config,DiagnosticStore store,MonitoringDiagnosticEvidence monitoring){this.probe=probe;this.config=config;this.store=store;this.monitoring=monitoring;}
    public synchronized DiagnosticResponse start(){
        if(closing)throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"진단 실행기가 종료 중입니다.");
        if(activeId!=null)throw new ResponseStatusException(HttpStatus.CONFLICT,"이미 진행 중인 진단이 있습니다. 이력에서 확인하세요.");
        if(lastStartedNanos!=0&&System.nanoTime()-lastStartedNanos<TimeUnit.MILLISECONDS.toNanos(config.getCooldownMs()))throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"연속 진단을 제한합니다. 잠시 후 다시 실행하세요.");
        var session=store.create(config.getTotalTimeoutMs());activeId=session.id();lastStartedNanos=System.nanoTime();
        runner.submit(()->run(session.id()));return session;
    }
    private void run(long id){
        long deadline=System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(config.getTotalTimeoutMs());
        AtomicReference<Interfaces> interfaces=new AtomicReference<>();boolean interrupted=false;
        try{
            for(CheckType type:CheckType.values()){
                long remaining=TimeUnit.NANOSECONDS.toMillis(deadline-System.nanoTime());
                if(remaining<=0||Thread.currentThread().isInterrupted()){interrupted=true;break;}
                store.beginCheck(id,type);Instant start=Instant.now();
                int timeout=(int)Math.min(config.getCheckTimeoutMs(),remaining);Future<CheckResult> future=null;
                CheckResult result;
                try{
                    future=checks.submit(()->perform(type,interfaces,timeout,start));
                    result=future.get(timeout,TimeUnit.MILLISECONDS);
                }catch(TimeoutException ex){result=unknown(type,start,"CHECK_TIMEOUT","검사 제한 시간이 지났습니다. 응답 실패로 확정하지 않습니다.");}
                catch(RejectedExecutionException ex){result=unknown(type,start,"WORKER_BUSY","이전 검사의 종료를 기다리고 있습니다.");}
                catch(ExecutionException ex){log.warn("진단 검사 오류: {} ({})",type,ex.getCause().getClass().getSimpleName());result=unknown(type,start,"CHECK_ERROR","검사 프로그램 오류로 결과를 확인할 수 없습니다.");}
                finally{if(future!=null&&!future.isDone())future.cancel(true);}
                store.append(id,result);
            }
        }catch(InterruptedException ex){Thread.currentThread().interrupt();interrupted=true;}
        catch(RuntimeException ex){log.error("진단 결과 저장/실행 실패: session={}",id,ex);interrupted=true;}
        finally{
            // 종료 시 interrupt 때문에 DB 저장이 실패하지 않도록 정리 구간에서만 상태를 보존하며 해제한다.
            boolean wasInterrupted=Thread.interrupted();
            try{store.finish(id,interrupted||wasInterrupted);}catch(RuntimeException ex){log.error("진단 종료 저장 실패: session={}",id,ex);}
            synchronized(this){if(activeId!=null&&activeId==id)activeId=null;}
            if(wasInterrupted)Thread.currentThread().interrupt();
        }
    }
    private CheckResult perform(CheckType type,AtomicReference<Interfaces> interfaces,int timeout,Instant start) throws Exception {
        String target=target(type);
        switch(type){
            case INTERFACES->{var found=probe.interfaces(timeout);interfaces.set(found);return result(type,target,found.hasActiveIpv4()?CheckStatus.PASS:CheckStatus.FAIL,null,found.hasActiveIpv4()?"활성 IPv4 인터페이스가 있습니다.":"활성 IPv4 인터페이스가 없습니다.",null,found.describe(),start);}
            case GATEWAY->{var found=interfaces.get();if(found==null||found.route()==null)return unknown(type,start,"GATEWAY_UNKNOWN","기본 게이트웨이를 확인할 수 없어 Ping을 수행하지 않았습니다.");return ping(type,found.route().gateway(),start);}
            case EXTERNAL_TCP->{try{return result(type,target,CheckStatus.PASS,probe.tcp(config.getExternalIp(),config.getExternalPort(),timeout),"설정된 외부 IP의 TCP 포트에 연결했습니다.",null,"해당 대상·포트의 연결 수립만 검사합니다. HTTPS/서비스 응답 검사가 아닙니다.",start);}
                catch(SocketTimeoutException ex){return result(type,target,CheckStatus.FAIL,null,"TCP 연결 시간 초과. 대상 또는 경로·정책 제한 가능성이 있습니다.","CONNECT_TIMEOUT","단일 대상 결과이며 전체 인터넷 장애를 확정하지 않습니다.",start);}
                catch(ConnectException|NoRouteToHostException ex){return result(type,target,CheckStatus.FAIL,null,"TCP 연결을 수립하지 못했습니다.","CONNECT_FAILED","대상 거부·경로·방화벽 정책을 확인하세요.",start);}}
            case EXTERNAL_ICMP->{if(!config.isExternalIcmp())return result(type,target,CheckStatus.SKIPPED,null,"외부 ICMP 검사는 설정에서 비활성화되어 있습니다.",null,"",start);return ping(type,config.getExternalIp(),start);}
            case DNS->{try{var addresses=probe.dns(config.getDnsName(),timeout);return result(type,target,addresses.isEmpty()?CheckStatus.UNKNOWN:CheckStatus.PASS,null,addresses.isEmpty()?"IPv4 해석 결과가 없습니다.":"도메인의 IPv4 주소를 해석했습니다.",addresses.isEmpty()?"NO_IPV4":null,"Java/OS 이름 해석: "+String.join(", ",addresses)+". JVM·OS 캐시 및 hosts 설정이 적용될 수 있어 특정 DNS 서버의 직접 질의 결과가 아닙니다.",start);}
                catch(UnknownHostException ex){return result(type,target,CheckStatus.FAIL,null,"도메인 이름 해석에 실패했습니다.","NAME_NOT_RESOLVED","OS/JVM 캐시와 hosts·VPN 경로가 적용될 수 있습니다.",start);}}
            case MONITORING->{return monitoring.observe();}
        }
        throw new IllegalStateException("Unknown check");
    }
    private CheckResult ping(CheckType type,String ip,Instant start){var r=probe.ping(ip);return result(type,ip,r.collectionError()!=null?CheckStatus.UNKNOWN:r.reachable()?CheckStatus.PASS:CheckStatus.FAIL,r.latencyMs(),r.collectionError()!=null?"Ping 수집 오류로 응답 여부를 확인하지 못했습니다.":r.reachable()?"ICMP 응답이 있습니다.":"제한 시간 안에 ICMP 응답을 받지 못했습니다.",r.collectionError(),"ICMP 차단·대상 정책·경로 문제를 구분하지 못합니다. 0 ms는 1 ms 미만입니다.",start);}
    private String target(CheckType type){return switch(type){case INTERFACES->"백엔드 Windows PC · IPv4";case GATEWAY->"기본 게이트웨이";case EXTERNAL_TCP->config.getExternalIp()+":"+config.getExternalPort();case EXTERNAL_ICMP->config.getExternalIp();case DNS->config.getDnsName();case MONITORING->"기존 실제 Ping 표본";};}
    private CheckResult unknown(CheckType type,Instant start,String code,String message){return result(type,target(type),CheckStatus.UNKNOWN,null,message,code,"검사 오류와 네트워크 응답 실패를 구분하세요.",start);}
    private CheckResult result(CheckType type,String target,CheckStatus status,Long latency,String message,String error,String details,Instant start){return new CheckResult(type,target,status,latency,message,error,details,start,Instant.now());}
    @Scheduled(fixedDelay=5000) public void expire(){store.expire();}
    @PreDestroy public void close(){synchronized(this){closing=true;}runner.shutdownNow();checks.shutdownNow();try{runner.awaitTermination(3,TimeUnit.SECONDS);}catch(InterruptedException ex){Thread.currentThread().interrupt();}}
}
