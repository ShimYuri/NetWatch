package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import org.springframework.stereotype.Component;
import java.util.*;

@Component
public class DiagnosticAnalyzer {
    public List<Finding> analyze(List<CheckResult> checks) {
        List<Finding> findings=new ArrayList<>();
        var local=find(checks,CheckType.INTERFACES); var gateway=find(checks,CheckType.GATEWAY);
        var external=find(checks,CheckType.EXTERNAL_TCP); var dns=find(checks,CheckType.DNS);
        if(failed(local)) findings.add(new Finding("LOCAL_LINK","활성 IPv4 인터페이스를 확인하지 못했습니다.",local.message(),"어댑터 연결·케이블·Wi-Fi 상태와 IP 설정을 확인하세요. IPv6 전용 연결은 이번 진단 범위 밖입니다."));
        if(failed(gateway)) findings.add(new Finding("GATEWAY","게이트웨이의 ICMP 응답이 없습니다. 장비 고장으로 확정할 수 없습니다.",gateway.message(),"IP·서브넷·공유기 연결과 ICMP 차단 정책을 확인하세요."));
        if(failed(external)) findings.add(new Finding("EXTERNAL_PATH","설정된 외부 대상의 TCP 연결이 실패했습니다.",
                (passed(gateway)?"게이트웨이는 ICMP에 응답함. ":"")+external.message(),
                "공유기 WAN·ISP 경로·VPN·방화벽·해당 대상의 접근 제한을 확인하세요. 단일 대상 실패로 전체 인터넷 장애를 확정하지 않습니다."));
        if(failed(dns)) findings.add(new Finding("NAME_RESOLUTION",passed(external)?"외부 IP 연결은 가능하지만 이름 해석이 실패했습니다.":"도메인 이름 해석이 실패했습니다. 외부 연결 결과와 함께 확인해야 합니다.",
                dns.message(),"도메인 자체의 유효성·hosts 파일·OS DNS 설정·VPN 이름 해석 경로를 확인하세요. DNS 서버 고장으로 확정하지 않습니다."));
        if(passed(external) && failed(gateway)) findings.add(new Finding("MIXED_EVIDENCE","게이트웨이 Ping 실패와 외부 TCP 성공이 함께 관측되었습니다.","외부 TCP 경로는 동작하므로 게이트웨이의 ICMP 정책 제한 또는 다른 경로일 수 있습니다.","ICMP 정책과 VPN/대상별 라우팅을 확인하세요."));
        var monitoring=find(checks,CheckType.MONITORING);
        if(failed(monitoring)) findings.add(new Finding("DEVICE_PATH","최근 관제에서 일부 장비만 연속 응답 실패 상태입니다.",monitoring.details(),"해당 장비의 전원·연결 경로·방화벽을 확인하세요. 관제 표본은 이 진단에서 새로 전송한 검사가 아닙니다."));
        checks.stream().filter(c->c.status()==CheckStatus.UNKNOWN).forEach(c->findings.add(new Finding("INSUFFICIENT_EVIDENCE","확인 불가: "+c.checkType(),c.message(),"수집 오류·시간 제한과 실행 환경을 확인한 뒤 다시 진단하세요. 확인 불가는 네트워크 장애 판정이 아닙니다.")));
        if(findings.isEmpty() && checks.stream().noneMatch(c->c.status()==CheckStatus.PASS))
            findings.add(new Finding("INSUFFICIENT_EVIDENCE","완료된 성공 검사가 없어 판단할 근거가 부족합니다.","검사 생략 또는 실행 중단 상태입니다.","진단 실행 상태와 제한 시간을 확인한 뒤 다시 시도하세요."));
        if(findings.isEmpty()) findings.add(new Finding("NO_FAILURE_OBSERVED","수행한 검사에서 실패가 관측되지 않았습니다.","검사한 시각·대상·프로토콜에 한정된 결과입니다.","문제가 지속되면 실제 서비스와 대상별 경로를 추가 확인하세요. 모든 네트워크가 정상임을 보장하지 않습니다."));
        return findings;
    }
    public OverallStatus overall(List<CheckResult> checks) {
        if(checks.stream().anyMatch(c->c.status()==CheckStatus.FAIL)) return OverallStatus.ATTENTION;
        if(checks.stream().anyMatch(c->c.status()==CheckStatus.UNKNOWN)) return OverallStatus.INCONCLUSIVE;
        return checks.stream().anyMatch(c->c.status()==CheckStatus.PASS)?OverallStatus.HEALTHY:OverallStatus.INCONCLUSIVE;
    }
    private CheckResult find(List<CheckResult> checks,CheckType type){return checks.stream().filter(c->c.checkType()==type).findFirst().orElse(null);}
    private boolean failed(CheckResult c){return c!=null&&c.status()==CheckStatus.FAIL;}
    private boolean passed(CheckResult c){return c!=null&&c.status()==CheckStatus.PASS;}
}
