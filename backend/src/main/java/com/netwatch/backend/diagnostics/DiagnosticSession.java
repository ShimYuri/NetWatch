package com.netwatch.backend.diagnostics;

import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.*;

@Entity
@Table(name="diagnostic_sessions",indexes=@Index(name="idx_diagnostic_started",columnList="startedAt"))
public class DiagnosticSession {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) Long id;
    @Version long version;
    @Column(nullable=false) Instant startedAt;
    @Column(nullable=false) Instant deadlineAt;
    Instant completedAt;
    @Enumerated(EnumType.STRING) @Column(nullable=false,length=20) RunState state=RunState.RUNNING;
    @Enumerated(EnumType.STRING) @Column(length=20) OverallStatus overallStatus;
    @Column(nullable=false,length=40) String targetScope="BACKEND_HOST_IPV4";
    @Column(nullable=false,length=1000) String summary="수동 진단을 실행하고 있습니다.";
    @Enumerated(EnumType.STRING) @Column(length=30) CheckType currentCheck;
    Instant checkStartedAt;
    @ElementCollection @CollectionTable(name="diagnostic_checks",joinColumns=@JoinColumn(name="session_id")) @OrderColumn(name="check_index")
    List<StoredCheck> checks=new ArrayList<>();
    @ElementCollection @CollectionTable(name="diagnostic_findings",joinColumns=@JoinColumn(name="session_id")) @OrderColumn(name="finding_index")
    List<StoredFinding> findings=new ArrayList<>();
    protected DiagnosticSession(){}
    DiagnosticSession(Instant now,int totalMs){startedAt=now;deadlineAt=now.plusMillis(totalMs);}
    @Embeddable public static class StoredCheck {
        @Enumerated(EnumType.STRING) @Column(length=30) CheckType checkType;
        @Column(length=300) String target;
        @Enumerated(EnumType.STRING) @Column(length=20) CheckStatus status;
        Long latencyMs;
        @Column(length=1000) String message;
        @Column(length=80) String errorCode;
        @Column(length=12000) String details;
        Instant startedAt; Instant completedAt;
        public StoredCheck(){}
        StoredCheck(CheckResult c){checkType=c.checkType();target=c.target();status=c.status();latencyMs=c.latencyMs();message=c.message();errorCode=c.errorCode();details=limit(c.details(),12000);startedAt=c.startedAt();completedAt=c.completedAt();}
        CheckResult dto(){return new CheckResult(checkType,target,status,latencyMs,message,errorCode,details,startedAt,completedAt);}
    }
    @Embeddable public static class StoredFinding {
        @Column(length=60) String category;
        @Column(length=1000) String description;
        @Column(length=12000) String evidence;
        @Column(length=2000) String recommendation;
        public StoredFinding(){}
        StoredFinding(Finding f){category=f.category();description=f.description();evidence=limit(f.evidence(),12000);recommendation=f.recommendation();}
        Finding dto(){return new Finding(category,description,evidence,recommendation);}
    }
    static String limit(String value,int max){return value==null?null:value.substring(0,Math.min(max,value.length()));}
}
