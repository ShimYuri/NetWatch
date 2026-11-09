package com.netwatch.backend.localnetwork;
import com.netwatch.backend.diagnostics.NetworkProbe;
import org.springframework.stereotype.Service;
import java.time.Instant;
import java.util.List;
@Service
public class LocalNetworkInventory {
    private final NetworkProbe probe;private LocalNetworkSnapshot cached;
    public LocalNetworkInventory(NetworkProbe probe){this.probe=probe;}
    public synchronized LocalNetworkSnapshot current(){
        if(cached!=null&&cached.checkedAt().isAfter(Instant.now().minusSeconds(3)))return cached;
        try{cached=LocalNetworkSnapshot.from(probe.interfaces(4000));}
        catch(Exception ex){if(ex instanceof InterruptedException)Thread.currentThread().interrupt();cached=new LocalNetworkSnapshot(List.of(),null,null,"UNKNOWN",null,null,null,null,false,Instant.now(),"INTERFACE_COLLECTION_ERROR","인터페이스 조회 실패. 이전 주소를 현재 값으로 대체하지 않습니다.");}
        return cached;
    }
}
