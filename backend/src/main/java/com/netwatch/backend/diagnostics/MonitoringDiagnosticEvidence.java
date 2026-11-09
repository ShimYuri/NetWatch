package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import com.netwatch.backend.device.*;
import com.netwatch.backend.metric.*;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.ArrayList;

@Component
public class MonitoringDiagnosticEvidence {
    private final DeviceMetricRepository metrics;
    public MonitoringDiagnosticEvidence(DeviceMetricRepository metrics){this.metrics=metrics;}
    @Transactional(readOnly=true,timeout=3) public CheckResult observe(){
        Instant start=Instant.now();var fresh=LocalDateTime.now().minusSeconds(30);int responding=0;var missing=new ArrayList<String>();
        for(var m:metrics.findLatestForActiveDevices()){
            var d=m.getDevice();
            // 실제 Ping의 현재 세션·최신 표본만 사용한다. 시연·수집 오류·오래된 값·일시적 1회 실패는 원인 근거에서 제외한다.
            if(d.getCollectionMode()!=CollectionMode.PING||m.getDataSource()!=CollectionMode.PING||m.getCollectionError()!=null||m.getCollectedAt().isBefore(fresh)||m.getCollectedAt().isAfter(LocalDateTime.now().plusSeconds(5)))continue;
            if(m.isReachable())responding++;
            else if(d.getStatus()==DeviceStatus.OFFLINE)missing.add(d.getName()+" ("+d.getIpAddress()+") · "+m.getCollectedAt());
        }
        boolean isolated=responding>0&&!missing.isEmpty();
        return new CheckResult(CheckType.MONITORING,"기존 실제 Ping 관제 표본",isolated?CheckStatus.FAIL:CheckStatus.SKIPPED,null,
                isolated?"다른 장비는 응답하나 일부 장비가 연속 응답 실패 상태입니다.":"특정 장비만의 문제를 판단할 비교 근거가 부족하거나 관측되지 않았습니다.",null,
                "source=REAL/PING · 진단 시각 "+start+" · 최근 30초 이내 실제 Ping 표본 · 응답 "+responding+"대 · 연속 무응답 "+missing.size()+"대\n"+String.join("\n",missing.stream().limit(20).toList()),start,Instant.now());
    }
}
