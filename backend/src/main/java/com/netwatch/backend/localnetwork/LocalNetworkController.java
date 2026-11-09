package com.netwatch.backend.localnetwork;
import com.netwatch.backend.device.dto.DeviceResponse;
import com.netwatch.backend.monitoring.MonitoringPolicy;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import java.util.List;
@RestController @RequestMapping("/api/local-network")
public class LocalNetworkController {
    private final LocalNetworkInventory inventory;private final LocalNetworkRegistration registration;private final MonitoringPolicy policy;
    public LocalNetworkController(LocalNetworkInventory inventory,LocalNetworkRegistration registration,MonitoringPolicy policy){this.inventory=inventory;this.registration=registration;this.policy=policy;}
    public record RegisterRequest(@AssertTrue(message="관제 대상 등록 안내를 확인하세요.") boolean approved,@NotBlank String expectedGateway,boolean confirmGatewayChange){}
    public record Mode(boolean simulationAllowed,String dataSource){}
    @GetMapping public LocalNetworkSnapshot get(){return inventory.current();}
    @GetMapping("/mode") public Mode mode(){return new Mode(policy.developmentFixtures(),"REAL");}
    @PostMapping("/register") public List<DeviceResponse> register(@Valid @RequestBody RegisterRequest r){return registration.register(r.expectedGateway(),r.confirmGatewayChange());}
}
