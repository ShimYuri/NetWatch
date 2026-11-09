package com.netwatch.backend.diagnostics;

import java.time.Instant;
import java.util.List;

public final class DiagnosticModels {
    private DiagnosticModels() {}
    public enum CheckType { INTERFACES, GATEWAY, EXTERNAL_TCP, EXTERNAL_ICMP, DNS, MONITORING }
    public enum CheckStatus { PASS, FAIL, UNKNOWN, SKIPPED }
    public enum RunState { RUNNING, COMPLETED, INTERRUPTED }
    public enum OverallStatus { HEALTHY, ATTENTION, INCONCLUSIVE }
    public record CheckResult(CheckType checkType, String target, CheckStatus status, Long latencyMs,
                              String message, String errorCode, String details, Instant startedAt, Instant completedAt) {}
    public record Finding(String category, String description, String evidence, String recommendation) {}
    public record Adapter(int index, String name, boolean up, boolean virtual, List<String> ipv4, String kind) {
        public Adapter(int index,String name,boolean up,boolean virtual,List<String> ipv4){this(index,name,up,virtual,ipv4,virtual?"VIRTUAL":"UNKNOWN");}
    }
    public record Route(int interfaceIndex, String gateway, long metric) {}
    public record Interfaces(List<Adapter> adapters, Route route, String routeNote) {
        public boolean hasActiveIpv4() { return adapters.stream().anyMatch(a -> a.up() && !a.ipv4().isEmpty()); }
        public String describe() {
            String rows = adapters.stream().map(a -> a.name()+" ["+a.index()+"] · "+(a.up()?"연결됨":"연결 안 됨")
                    + (a.virtual()?" · 가상 인터페이스":"")+" · "+String.join(", ", a.ipv4())).reduce((a,b)->a+"\n"+b).orElse("인터페이스 없음");
            return rows+"\n"+(route==null?"기본 게이트웨이 UNKNOWN": "기본 경로: 인터페이스 "+route.interfaceIndex()+" / "+route.gateway()+" / 합산 메트릭 "+route.metric())
                    +"\n"+routeNote;
        }
    }
}
