package com.netwatch.backend.discovery;

import com.netwatch.backend.discovery.DiscoveryModels.Mode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.net.URI;
import java.util.List;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/discovery")
public class DiscoveryController {
  private final DiscoveryService service;
  private final DiscoveryStore store;
  private final DiscoveryProperties config;

  public DiscoveryController(
      DiscoveryService service, DiscoveryStore store, DiscoveryProperties config) {
    this.service = service;
    this.store = store;
    this.config = config;
  }

  public record PassiveRequest(@NotBlank @Size(max = 64) String fingerprint) {}

  public record ActiveRequest(
      @AssertTrue(message = "현재 개인 네트워크 범위를 승인하세요.") boolean approved,
      @NotBlank @Size(max = 64) String fingerprint,
      @NotBlank @Size(max = 20) String cidr) {}

  public record ScopeResponse(
      DiscoveryScope scope,
      int concurrency,
      int requestsPerSecond,
      int probeTimeoutMs,
      int totalTimeoutMs,
      int cooldownMs) {}

  @GetMapping("/scope")
  public ScopeResponse scope() {
    return new ScopeResponse(
        service.scope(),
        config.getConcurrency(),
        config.getRequestsPerSecond(),
        config.getProbeTimeoutMs(),
        config.getTotalTimeoutMs(),
        config.getCooldownMs());
  }

  @PostMapping(path = "/passive", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<DiscoveryResponse> passive(@Valid @RequestBody PassiveRequest request) {
    return accepted(service.start(Mode.PASSIVE, request.fingerprint(), null, false));
  }

  @PostMapping(path = "/active", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<DiscoveryResponse> active(@Valid @RequestBody ActiveRequest request) {
    return accepted(
        service.start(Mode.ACTIVE, request.fingerprint(), request.cidr(), request.approved()));
  }

  private ResponseEntity<DiscoveryResponse> accepted(DiscoveryResponse result) {
    return ResponseEntity.accepted()
        .location(URI.create("/api/discovery/sessions/" + result.id()))
        .body(result);
  }

  @GetMapping("/sessions")
  public List<DiscoveryResponse> history(@RequestParam(required = false) Long before) {
    return store.history(before);
  }

  @GetMapping("/sessions/{id}")
  public DiscoveryResponse get(@PathVariable long id) {
    return store.get(id);
  }

  @PostMapping("/sessions/{id}/cancel")
  public DiscoveryResponse cancel(@PathVariable long id) {
    return service.cancel(id);
  }
}
