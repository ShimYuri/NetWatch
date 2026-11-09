package com.netwatch.backend.traffic;

import jakarta.validation.constraints.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@Component
@Validated
@ConfigurationProperties(prefix = "netwatch.traffic")
public class TrafficProperties {
  @Min(5000)
  @Max(10000)
  private int intervalMs = 10000;

  public int getIntervalMs() {
    return intervalMs;
  }

  public void setIntervalMs(int value) {
    intervalMs = value;
  }
}
