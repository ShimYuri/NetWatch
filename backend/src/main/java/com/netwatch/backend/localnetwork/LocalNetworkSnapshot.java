package com.netwatch.backend.localnetwork;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import java.time.Instant;
import java.util.List;
public record LocalNetworkSnapshot(List<Adapter> interfaces, Integer interfaceIndex, String interfaceName,
        String interfaceKind,String ipv4,Integer prefixLength,String subnetMask,String gateway,
        boolean connected,Instant checkedAt,String error,String note){
    public static LocalNetworkSnapshot from(Interfaces source){
        Route route=source.route();
        Adapter primary=route==null?null:source.adapters().stream().filter(a->a.index()==route.interfaceIndex()).findFirst().orElse(null);
        String address=primary==null?null:primary.ipv4().stream().filter(a->a.matches("(?:[0-9]{1,3}\\.){3}[0-9]{1,3}/(?:[0-9]|[12][0-9]|3[0-2])")).findFirst().orElse(null);
        Integer prefix=address==null?null:Integer.valueOf(address.split("/")[1]);
        String ip=address==null?null:address.split("/")[0];
        return new LocalNetworkSnapshot(source.adapters(),primary==null?null:primary.index(),primary==null?null:primary.name(),primary==null?"UNKNOWN":primary.kind(),ip,prefix,prefix==null?null:mask(prefix),route==null?null:route.gateway(),primary!=null&&primary.up()&&ip!=null,Instant.now(),null,source.routeNote());
    }
    public static String mask(int prefix){
        if(prefix<0||prefix>32)throw new IllegalArgumentException("Invalid prefix");
        long bits=prefix==0?0:(0xffffffffL<<(32-prefix))&0xffffffffL;
        return ((bits>>24)&255)+"."+((bits>>16)&255)+"."+((bits>>8)&255)+"."+(bits&255);
    }
    public boolean hasActiveIpv4(){return interfaces.stream().anyMatch(a->a.up()&&!a.ipv4().isEmpty());}
    public String describe(){return "source=REAL/LOCAL_INTERFACE · "+checkedAt+"\n"+interfaces.stream().map(a->a.name()+" · "+a.kind()+" · "+(a.up()?"연결됨":"연결 안 됨")+" · "+String.join(", ",a.ipv4())).reduce((a,b)->a+"\n"+b).orElse("인터페이스 정보 없음")+"\nIPv4="+ipv4+" / mask="+subnetMask+" / gateway="+gateway+"\n"+note;}
}
