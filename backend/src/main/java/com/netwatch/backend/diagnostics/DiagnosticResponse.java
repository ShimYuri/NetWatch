package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import java.time.Instant;
import java.util.List;
public record DiagnosticResponse(Long id,long version,Instant startedAt,Instant completedAt,Instant deadlineAt,
        RunState state,OverallStatus overallStatus,String targetScope,String summary,CheckType currentCheck,
        Instant checkStartedAt,List<CheckResult> checks,List<Finding> findings) {
    static DiagnosticResponse from(DiagnosticSession s,boolean detailed){
        return new DiagnosticResponse(s.id,s.version,s.startedAt,s.completedAt,s.deadlineAt,s.state,s.overallStatus,
                s.targetScope,s.summary,s.currentCheck,s.checkStartedAt,
                detailed?s.checks.stream().map(DiagnosticSession.StoredCheck::dto).toList():List.of(),
                detailed?s.findings.stream().map(DiagnosticSession.StoredFinding::dto).toList():List.of());
    }
}
