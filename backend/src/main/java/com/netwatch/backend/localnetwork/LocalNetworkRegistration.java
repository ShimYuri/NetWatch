package com.netwatch.backend.localnetwork;
import com.netwatch.backend.device.*;
import com.netwatch.backend.device.dto.DeviceResponse;
import com.netwatch.backend.websocket.CommittedMessagePublisher;
import com.netwatch.backend.monitoring.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
@Service
public class LocalNetworkRegistration {
    private final LocalNetworkInventory inventory;private final DeviceRepository devices;private final CommittedMessagePublisher publisher;
    private final DeviceStatusEvaluator evaluator;private final DevicePacketLossTracker loss;
    public LocalNetworkRegistration(LocalNetworkInventory inventory,DeviceRepository devices,CommittedMessagePublisher publisher,DeviceStatusEvaluator evaluator,DevicePacketLossTracker loss){this.inventory=inventory;this.devices=devices;this.publisher=publisher;this.evaluator=evaluator;this.loss=loss;}
    @Transactional public synchronized List<DeviceResponse> register(String expectedGateway,boolean confirmGatewayChange){
        var s=inventory.current();
        if(s.error()!=null||!s.connected()||s.gateway()==null)throw problem("활성 IPv4와 기본 게이트웨이를 확인한 후 등록하세요.");
        if(!s.gateway().equals(expectedGateway))throw problem("관측한 게이트웨이가 변경됐습니다. 새로고침 후 다시 확인하세요.");
        Device gateway=devices.findByLocalBindingAndDeletedFalse("PRIMARY_GATEWAY").orElse(null);
        if(gateway!=null&&!gateway.getIpAddress().equals(s.gateway())&&!confirmGatewayChange)throw problem("기본 게이트웨이가 바뀌었습니다. 기존 장비 매핑을 확인하세요.");
        if(gateway==null)gateway=devices.findByIpAddress(s.gateway()).orElse(null);
        if(gateway==null)gateway=new Device("기본 게이트웨이",DeviceType.ROUTER,s.gateway(),null,false);
        else if(devices.findByIdAndDeletedFalse(gateway.getId()).isEmpty())throw problem("게이트웨이 IP가 보관된 장비와 중복됩니다. 자동으로 복원하지 않습니다.");
        if(devices.existsByIpAddressAndIdNot(s.gateway(),gateway.getId()==null?-1L:gateway.getId()))throw problem("변경된 게이트웨이 IP가 다른 장비와 중복됩니다.");
        gateway.configure(gateway.getName(),DeviceType.ROUTER,s.gateway(),gateway.getHostname(),false,CollectionMode.PING,SimulationScenario.NORMAL);
        gateway.bindLocal("PRIMARY_GATEWAY");devices.saveAndFlush(gateway);
        Device local=devices.findByLocalBindingAndDeletedFalse("LOCAL_HOST").orElse(null);
        if(local==null){if(devices.existsByIpAddress(s.ipv4()))throw problem("로컬 PC IP가 기존 장비와 중복됩니다. 먼저 장비를 확인하세요.");local=new Device("NetWatch Local PC",DeviceType.COMPUTER,s.ipv4(),null,false);}
        else if(devices.existsByIpAddressAndIdNot(s.ipv4(),local.getId()))throw problem("새 PC IP가 다른 장비와 중복됩니다.");
        local.bindLocal("LOCAL_HOST");local.configure(local.getName(),DeviceType.COMPUTER,s.ipv4(),null,false,CollectionMode.LOCAL_INTERFACE,SimulationScenario.NORMAL);devices.saveAndFlush(local);
        for(Device d:List.of(gateway,local)){evaluator.forget(d.getId());loss.forget(d.getId());publisher.send("/topic/inventory",Map.of("deviceId",d.getId(),"action","UPDATED"));}
        return List.of(DeviceResponse.from(gateway),DeviceResponse.from(local));
    }
    private ResponseStatusException problem(String message){return new ResponseStatusException(HttpStatus.CONFLICT,message);}
}
