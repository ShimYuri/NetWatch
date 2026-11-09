package com.netwatch.backend.traffic;

import com.netwatch.backend.traffic.TrafficModels.Sample;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@RestController
@Validated
public class TrafficController {
  private final TrafficStore store;

  public TrafficController(TrafficStore store) {
    this.store = store;
  }

  @GetMapping("/api/traffic/latest")
  public List<Sample> latest() {
    return store.latest();
  }

  @GetMapping("/api/devices/{id}/traffic")
  public List<Sample> history(
      @PathVariable long id, @RequestParam(defaultValue = "15") @Min(1) @Max(1440) int minutes) {
    return store.history(id, minutes);
  }
}
