package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.time.Instant;
import java.util.List;

@Service
public class DiagnosticStore {
    private final DiagnosticRepository repository;
    private final DiagnosticAnalyzer analyzer;
    public DiagnosticStore(DiagnosticRepository repository,DiagnosticAnalyzer analyzer){this.repository=repository;this.analyzer=analyzer;}
    @Transactional public DiagnosticResponse create(int duration){return DiagnosticResponse.from(repository.saveAndFlush(new DiagnosticSession(Instant.now(),duration)),true);}
    @Transactional(readOnly=true) public DiagnosticResponse get(long id){return DiagnosticResponse.from(entity(id),true);}
    @Transactional(readOnly=true) public List<DiagnosticResponse> history(Long before){
        if(before!=null&&before<1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"이력 커서는 양수여야 합니다.");
        return (before==null?repository.findTop50ByOrderByIdDesc():repository.findTop50ByIdLessThanOrderByIdDesc(before)).stream().map(s->DiagnosticResponse.from(s,false)).toList();
    }
    @Transactional public void beginCheck(long id,CheckType type){var s=entity(id);if(s.state!=RunState.RUNNING)return;s.currentCheck=type;s.checkStartedAt=Instant.now();}
    @Transactional public void append(long id,CheckResult result){var s=entity(id);if(s.state!=RunState.RUNNING)return;s.checks.add(new DiagnosticSession.StoredCheck(result));s.currentCheck=null;s.checkStartedAt=null;}
    @Transactional public void finish(long id,boolean interrupted){var s=entity(id);if(s.state==RunState.RUNNING)complete(s,interrupted);}
    @Transactional public void expire(){
        // 재시작 전에 중단된 진단도 전체 제한 시간이 지나면 이력에서 종료한다. 이미 저장한 검사는 보존한다.
        repository.findByStateAndDeadlineAtBefore(RunState.RUNNING,Instant.now().minusSeconds(2)).forEach(s->complete(s,true));
    }
    private void complete(DiagnosticSession s,boolean interrupted){
        Instant end=Instant.now();
        for(CheckType type:CheckType.values()) if(s.checks.stream().noneMatch(c->c.checkType==type))
            s.checks.add(new DiagnosticSession.StoredCheck(new CheckResult(type,"검사 미완료",CheckStatus.SKIPPED,null,"진단 중단 또는 전체 시간 제한으로 수행하지 못했습니다.","SESSION_INTERRUPTED","이전 검사 결과는 보존됩니다.",s.checkStartedAt==null?end:s.checkStartedAt,end)));
        var checks=s.checks.stream().map(DiagnosticSession.StoredCheck::dto).toList();
        s.findings.clear();analyzer.analyze(checks).forEach(f->s.findings.add(new DiagnosticSession.StoredFinding(f)));
        s.state=interrupted?RunState.INTERRUPTED:RunState.COMPLETED;
        s.overallStatus=interrupted?OverallStatus.INCONCLUSIVE:analyzer.overall(checks);
        s.summary=interrupted?"진단이 중단되었습니다. 완료된 검사만 확인하세요.":switch(s.overallStatus){case HEALTHY->"수행한 검사에서 실패가 관측되지 않았습니다.";case ATTENTION->"확인이 필요한 관측 결과가 있습니다. 원인 후보와 근거를 확인하세요.";case INCONCLUSIVE->"일부 검사를 확인할 수 없습니다. 추가 점검이 필요합니다.";};
        s.currentCheck=null;s.checkStartedAt=null;s.completedAt=end;
    }
    private DiagnosticSession entity(long id){return repository.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"진단 이력을 찾을 수 없습니다."));}
}
