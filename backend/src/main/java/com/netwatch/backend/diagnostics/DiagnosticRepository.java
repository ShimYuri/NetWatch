package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.RunState;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.List;
public interface DiagnosticRepository extends JpaRepository<DiagnosticSession,Long> {
    List<DiagnosticSession> findTop50ByOrderByIdDesc();
    List<DiagnosticSession> findTop50ByIdLessThanOrderByIdDesc(Long before);
    List<DiagnosticSession> findByStateAndDeadlineAtBefore(RunState state,Instant before);
}
