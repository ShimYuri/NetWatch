package com.netwatch.backend.discovery;

import jakarta.validation.constraints.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@Component
@Validated
@ConfigurationProperties(prefix = "netwatch.discovery")
public class DiscoveryProperties {
  @Min(1)
  @Max(4)
  private int concurrency = 4;

  @Min(1)
  @Max(4)
  private int requestsPerSecond = 4;

  @Min(100)
  @Max(3000)
  private int probeTimeoutMs = 2500;

  @Min(1000)
  @Max(600000)
  private int totalTimeoutMs = 300000;

  @Min(1000)
  @Max(3600000)
  private int cooldownMs = 30000;

  public int getConcurrency() {
    return concurrency;
  }

  public void setConcurrency(int v) {
    concurrency = v;
  }

  public int getRequestsPerSecond() {
    return requestsPerSecond;
  }

  public void setRequestsPerSecond(int v) {
    requestsPerSecond = v;
  }

  public int getProbeTimeoutMs() {
    return probeTimeoutMs;
  }

  public void setProbeTimeoutMs(int v) {
    probeTimeoutMs = v;
  }

  public int getTotalTimeoutMs() {
    return totalTimeoutMs;
  }

  public void setTotalTimeoutMs(int v) {
    totalTimeoutMs = v;
  }

  public int getCooldownMs() {
    return cooldownMs;
  }

  public void setCooldownMs(int v) {
    cooldownMs = v;
  }
}
