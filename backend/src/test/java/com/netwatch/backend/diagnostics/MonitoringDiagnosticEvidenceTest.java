package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import com.netwatch.backend.device.*;
import com.netwatch.backend.metric.*;
import com.netwatch.backend.monitoring.MonitoringSample;
import org.junit.jupiter.api.Test;
import java.time.LocalDateTime;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
class MonitoringDiagnosticEvidenceTest {
    DeviceMetric metric(String name,boolean reachable,DeviceStatus state,CollectionMode source,LocalDateTime time){var d=new Device(name,DeviceType.SERVER,"192.0.2.2",null,false);d.configure(name,DeviceType.SERVER,"192.0.2.2",null,false,source,SimulationScenario.NORMAL);d.updateStatus(state);return new DeviceMetric(d,new MonitoringSample(reachable,reachable?2L:null,reachable?0.0:100.0,null,null,null,null,source,time));}
    @Test void onlyFreshConfirmedRealOutageWithRespondingPeersIsEvidence(){var repo=mock(DeviceMetricRepository.class);var engine=new MonitoringDiagnosticEvidence(repo);var now=LocalDateTime.now();when(repo.findLatestForActiveDevices()).thenReturn(List.of(metric("ok",true,DeviceStatus.ONLINE,CollectionMode.PING,now),metric("missing",false,DeviceStatus.OFFLINE,CollectionMode.PING,now)));assertEquals(CheckStatus.FAIL,engine.observe().status());}
    @Test void simulationStaleSamplesAndTransientMissAreNotConfirmedOutages(){var repo=mock(DeviceMetricRepository.class);var engine=new MonitoringDiagnosticEvidence(repo);var now=LocalDateTime.now();when(repo.findLatestForActiveDevices()).thenReturn(List.of(metric("ok",true,DeviceStatus.ONLINE,CollectionMode.PING,now),metric("sim",false,DeviceStatus.OFFLINE,CollectionMode.SIMULATION,now),metric("old",false,DeviceStatus.OFFLINE,CollectionMode.PING,now.minusMinutes(1)),metric("transient",false,DeviceStatus.ONLINE,CollectionMode.PING,now)));assertEquals(CheckStatus.SKIPPED,engine.observe().status());}
}
