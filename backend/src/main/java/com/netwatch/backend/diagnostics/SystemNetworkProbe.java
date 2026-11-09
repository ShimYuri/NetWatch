package com.netwatch.backend.diagnostics;

import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import com.netwatch.backend.monitoring.*;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Component;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

@Component
public class SystemNetworkProbe implements NetworkProbe {
    // 명령문은 상수이며 사용자 입력·설정값을 삽입하지 않는다. 네트워크 설정을 읽기만 한다.
    static final String ROUTE_SCRIPT = """
        $ErrorActionPreference='Stop';
        Get-NetAdapter -IncludeHidden | ForEach-Object { 'A|{0}|{1}|{2}|{3}' -f $_.InterfaceIndex,$_.InterfaceType,[int]$_.Virtual,[int]$_.HardwareInterface };
        $ifs=@{}; Get-NetIPInterface -AddressFamily IPv4 | Where-Object ConnectionState -eq Connected | ForEach-Object { $ifs[[int]$_.InterfaceIndex]=[long]$_.InterfaceMetric };
        Get-NetRoute -AddressFamily IPv4 -PolicyStore ActiveStore | Where-Object { $_.DestinationPrefix -eq '0.0.0.0/0' -and $ifs.ContainsKey([int]$_.InterfaceIndex) } | ForEach-Object { '{0}|{1}|{2}' -f $_.InterfaceIndex,$_.NextHop,([long]$_.RouteMetric+$ifs[[int]$_.InterfaceIndex]) }
        """;
    private final PingCollector ping;
    private final Set<Socket> activeSockets=ConcurrentHashMap.newKeySet();
    private final Set<Process> activeProcesses=ConcurrentHashMap.newKeySet();
    private volatile boolean closing;
    // OS 이름 해석은 interrupt에 즉시 응답하지 않을 수 있다. 작업자 1개·대기열 0으로 누적을 제한한다.
    private final ThreadPoolExecutor resolver = new ThreadPoolExecutor(1,1,0,TimeUnit.SECONDS,new SynchronousQueue<>(),
            r->{Thread t=new Thread(r,"diagnostics-dns"); t.setDaemon(true); return t;});
    public SystemNetworkProbe(PingCollector ping){this.ping=ping;}
    @Override public Interfaces interfaces(int timeoutMs) throws Exception {
        if(closing) throw new IllegalStateException("PROBE_STOPPED");
        List<Adapter> adapters=new ArrayList<>();
        for(NetworkInterface n: Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if(n.isLoopback()) continue;
            var addresses=n.getInterfaceAddresses().stream().filter(a->a.getAddress() instanceof Inet4Address)
                    .map(a->a.getAddress().getHostAddress()+"/"+a.getNetworkPrefixLength()).toList();
            adapters.add(new Adapter(n.getIndex(),n.getDisplayName(),n.isUp(),n.isVirtual(),addresses));
        }
        if(!System.getProperty("os.name").toLowerCase(Locale.ROOT).contains("win"))
            return new Interfaces(adapters,null,"기본 경로 조회는 Windows만 지원합니다. IPv4 진단이며 IPv6 전용 연결은 평가하지 않습니다.");
        Process p=null;
        try {
            p=new ProcessBuilder("powershell.exe","-NoLogo","-NoProfile","-NonInteractive","-Command",ROUTE_SCRIPT).redirectErrorStream(true).start();
            activeProcesses.add(p);
            if(closing) throw new IllegalStateException("PROBE_STOPPED");
            if(!p.waitFor(timeoutMs,TimeUnit.MILLISECONDS)) return new Interfaces(adapters,null,"기본 경로 조회 시간 초과. VPN의 분할 경로는 별도 확인이 필요합니다.");
            String output=new String(p.getInputStream().readNBytes(32768),StandardCharsets.ISO_8859_1);
            if(p.exitValue()!=0) return new Interfaces(adapters,null,"기본 경로 조회 오류. 권한 또는 Windows 네트워크 서비스를 확인하세요.");
            adapters=enrichAdapters(adapters,output);
            List<Route> routes=parseRoutes(output);
            Route best=routes.isEmpty()?null:routes.getFirst();
            String note="활성 IPv4 기본 경로의 RouteMetric+InterfaceMetric 최소값 기준입니다. VPN 분할 경로·대상별 세부 경로와 실제 출구가 다를 수 있습니다. IPv6 제외.";
            if(routes.size()>1 && routes.get(0).metric()==routes.get(1).metric()) note+=" 동순위 기본 경로가 있어 게이트웨이 검사는 생략합니다.";
            if(routes.size()>1 && routes.get(0).metric()==routes.get(1).metric()) best=null;
            return new Interfaces(adapters,best,note);
        } catch(java.io.IOException ex) {
            return new Interfaces(adapters,null,"기본 경로 명령 실행 불가. 게이트웨이 UNKNOWN.");
        } finally {
            if(p!=null){activeProcesses.remove(p);p.destroyForcibly(); try{p.getInputStream().close();p.getOutputStream().close();p.getErrorStream().close();}catch(java.io.IOException ignored){}}
        }
    }
    static List<Adapter> enrichAdapters(List<Adapter> adapters,String output){
        Map<Integer,String> kinds=new HashMap<>();
        for(String line:output.split("\\R")){
            if(!line.matches("A\\|[0-9]{1,9}\\|[0-9]{1,9}\\|[01]\\|[01]"))continue;
            String[] f=line.split("\\|");int type=Integer.parseInt(f[2]);
            String kind=(type==131||type==23)?"VPN":f[3].equals("1")?"VIRTUAL":type==71?"WIFI":type==6&&f[4].equals("1")?"ETHERNET":"UNKNOWN";
            kinds.put(Integer.parseInt(f[1]),kind);
        }
        return adapters.stream().map(a->new Adapter(a.index(),a.name(),a.up(),a.virtual(),a.ipv4(),kinds.getOrDefault(a.index(),a.kind()))).toList();
    }
    static List<Route> parseRoutes(String output) {
        List<Route> routes=new ArrayList<>();
        for(String row:output.split("\\R")) {
            String[] fields=row.trim().split("\\|");
            if(fields.length!=3 || !fields[0].matches("[0-9]{1,9}") || !fields[2].matches("[0-9]{1,12}")) continue;
            if(!validIpv4(fields[1]) || fields[1].equals("0.0.0.0")) continue;
            routes.add(new Route(Integer.parseInt(fields[0]),fields[1],Long.parseLong(fields[2])));
        }
        return routes.stream().distinct().sorted(Comparator.comparingLong(Route::metric).thenComparingInt(Route::interfaceIndex)).toList();
    }
    static boolean validIpv4(String ip) {
        return ip!=null && ip.matches("(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])");
    }
    @Override public PingResult ping(String ip){return ping.ping(ip);}
    @Override public long tcp(String ip,int port,int timeoutMs) throws Exception {
        if(!validIpv4(ip)) throw new IllegalArgumentException("INVALID_TARGET");
        long start=System.nanoTime();
        try(Socket socket=new Socket()) {
            activeSockets.add(socket);
            if(closing) throw new IllegalStateException("PROBE_STOPPED");
            socket.connect(new InetSocketAddress(ip,port),timeoutMs);
            return TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-start);
        } finally { activeSockets.removeIf(Socket::isClosed); }
    }
    @Override public List<String> dns(String domain,int timeoutMs) throws Exception {
        Future<List<String>> result=resolver.submit(()->Arrays.stream(InetAddress.getAllByName(domain))
                .filter(a->a instanceof Inet4Address).map(InetAddress::getHostAddress).distinct().toList());
        try {return result.get(timeoutMs,TimeUnit.MILLISECONDS);}
        catch(ExecutionException ex){if(ex.getCause() instanceof Exception cause) throw cause; throw ex;}
        finally {if(!result.isDone()) result.cancel(true);}
    }
    @PreDestroy public void close(){
        closing=true;resolver.shutdownNow();activeProcesses.forEach(Process::destroyForcibly);
        activeSockets.forEach(s->{try{s.close();}catch(java.io.IOException ignored){}});
    }
}
