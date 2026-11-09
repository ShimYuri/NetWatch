package com.netwatch.backend.monitoring;
import com.netwatch.backend.device.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;
class ProductionPolicyTest {
    @Test void productionDoesNotExposeSimulationButTestProfileCan(){
        var env=new MockEnvironment();var policy=new MonitoringPolicy(env);
        var d=new Device("fixture",DeviceType.SERVER,"192.0.2.1",null,false);
        d.configure("fixture",DeviceType.SERVER,"192.0.2.1",null,false,CollectionMode.SIMULATION,SimulationScenario.NORMAL);
        assertFalse(policy.visible(d));env.setActiveProfiles("test");assertTrue(policy.visible(d));
    }
    @Test void realDevicesRemainVisible(){assertTrue(new MonitoringPolicy(new MockEnvironment()).visible(new Device("real",DeviceType.ROUTER,"192.0.2.2",null,false)));}
}
