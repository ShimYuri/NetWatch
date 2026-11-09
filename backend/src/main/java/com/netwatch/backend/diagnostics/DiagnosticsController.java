package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.CheckResult;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api/diagnostics")
public class DiagnosticsController {
    private final DiagnosticsService service;private final DiagnosticStore store;private final DiagnosticProperties config;
    public DiagnosticsController(DiagnosticsService service,DiagnosticStore store,DiagnosticProperties config){this.service=service;this.store=store;this.config=config;}
    public record StartRequest(@AssertTrue(message="외부 대상 연결 및 로컬 이력 저장 안내를 확인해 주세요.") boolean approved){}
    public record Options(String targetScope,String externalIp,int externalPort,String dnsName,boolean externalIcmp,int checkTimeoutMs,int totalTimeoutMs,int cooldownMs){}
    @GetMapping("/config") public Options options(){return new Options("BACKEND_HOST_IPV4",config.getExternalIp(),config.getExternalPort(),config.getDnsName(),config.isExternalIcmp(),config.getCheckTimeoutMs(),config.getTotalTimeoutMs(),config.getCooldownMs());}
    @PostMapping(consumes=MediaType.APPLICATION_JSON_VALUE) public ResponseEntity<DiagnosticResponse> start(@Valid @RequestBody StartRequest request){var result=service.start();return ResponseEntity.accepted().location(URI.create("/api/diagnostics/"+result.id())).body(result);}
    @GetMapping public List<DiagnosticResponse> history(@RequestParam(required=false) Long before){return store.history(before);}
    @GetMapping("/{id}") public DiagnosticResponse get(@PathVariable long id){return store.get(id);}
    @GetMapping("/{id}/checks") public List<CheckResult> checks(@PathVariable long id){return store.get(id).checks();}
}
