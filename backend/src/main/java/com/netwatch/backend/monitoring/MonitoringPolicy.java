package com.netwatch.backend.monitoring;
import com.netwatch.backend.device.*;
import org.springframework.core.env.*;
import org.springframework.stereotype.Component;
@Component
public class MonitoringPolicy {
    private final Environment environment;
    public MonitoringPolicy(Environment environment){this.environment=environment;}
    public boolean developmentFixtures(){return environment.acceptsProfiles(Profiles.of("test"));}
    public boolean visible(Device device){return device.getCollectionMode()!=CollectionMode.SIMULATION||developmentFixtures();}
}
