package com.netwatch.backend.snmp;

import com.netwatch.backend.snmp.SnmpModels.View;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/devices/{id}/snmp")
public class SnmpController {
  private final SnmpService service;

  public SnmpController(SnmpService service) {
    this.service = service;
  }

  public record Approval(
      @AssertTrue boolean approved,
      @NotBlank @Size(max = 40) String profileId,
      @NotBlank @Size(max = 15) String expectedIp,
      @NotBlank @Size(max = 64) String fingerprint) {}

  @GetMapping
  public View get(@PathVariable long id) {
    return service.view(id);
  }

  @PostMapping("/enable")
  public View enable(@PathVariable long id, @Valid @RequestBody Approval r) {
    return service.enable(id, r.profileId(), r.expectedIp(), r.fingerprint(), r.approved());
  }

  @PostMapping("/test")
  public View test(@PathVariable long id) {
    return service.collect(id);
  }

  @DeleteMapping
  public View disable(@PathVariable long id) {
    return service.disable(id);
  }
}
