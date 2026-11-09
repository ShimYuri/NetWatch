package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import org.junit.jupiter.api.Test;
import java.time.Instant;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
class DiagnosticAnalyzerTest {
    DiagnosticAnalyzer engine=new DiagnosticAnalyzer();
    CheckResult check(CheckType type,CheckStatus status){return new CheckResult(type,"target",status,null,"observed",null,"evidence",Instant.now(),Instant.now());}
    @Test void passingChecksRemainVisibleAndHaveLimitedConclusion(){var c=List.of(check(CheckType.INTERFACES,CheckStatus.PASS),check(CheckType.EXTERNAL_TCP,CheckStatus.PASS),check(CheckType.DNS,CheckStatus.PASS));assertEquals(OverallStatus.HEALTHY,engine.overall(c));assertEquals("NO_FAILURE_OBSERVED",engine.analyze(c).getFirst().category());}
    @Test void inactiveInterfaceSuggestsLocalCheck(){assertEquals("LOCAL_LINK",engine.analyze(List.of(check(CheckType.INTERFACES,CheckStatus.FAIL))).getFirst().category());}
    @Test void gatewayIcmpFailureWithTcpSuccessIsNotAnInternetOutage(){var f=engine.analyze(List.of(check(CheckType.GATEWAY,CheckStatus.FAIL),check(CheckType.EXTERNAL_TCP,CheckStatus.PASS)));assertTrue(f.stream().anyMatch(x->x.category().equals("MIXED_EVIDENCE")));assertFalse(f.stream().anyMatch(x->x.category().equals("EXTERNAL_PATH")));}
    @Test void gatewaySuccessAndExternalFailureSuggestExternalPath(){assertTrue(engine.analyze(List.of(check(CheckType.GATEWAY,CheckStatus.PASS),check(CheckType.EXTERNAL_TCP,CheckStatus.FAIL))).stream().anyMatch(x->x.category().equals("EXTERNAL_PATH")));}
    @Test void dnsFailureComparedWithTcpSuccess(){assertTrue(engine.analyze(List.of(check(CheckType.EXTERNAL_TCP,CheckStatus.PASS),check(CheckType.DNS,CheckStatus.FAIL))).getFirst().description().contains("외부 IP 연결은 가능"));}
    @Test void missingGatewayOrCollectorErrorIsInconclusive(){var c=List.of(check(CheckType.GATEWAY,CheckStatus.UNKNOWN),check(CheckType.EXTERNAL_TCP,CheckStatus.PASS));assertEquals(OverallStatus.INCONCLUSIVE,engine.overall(c));assertEquals("INSUFFICIENT_EVIDENCE",engine.analyze(c).getFirst().category());}
    @Test void monitoringFailureIsAuxiliaryEvidence(){assertEquals("DEVICE_PATH",engine.analyze(List.of(check(CheckType.MONITORING,CheckStatus.FAIL))).getFirst().category());}
    @Test void entirelySkippedRunDoesNotSuggestSuccessfulDiagnosis(){var c=List.of(check(CheckType.INTERFACES,CheckStatus.SKIPPED));assertEquals(OverallStatus.INCONCLUSIVE,engine.overall(c));assertEquals("INSUFFICIENT_EVIDENCE",engine.analyze(c).getFirst().category());}
}
