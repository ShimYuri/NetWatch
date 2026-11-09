package com.netwatch.backend.traffic;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(
    name = "netwatch.traffic.enabled",
    havingValue = "true",
    matchIfMissing = true)
public class TrafficScheduler {
  private final LocalTrafficService local;

  public TrafficScheduler(LocalTrafficService local) {
    this.local = local;
  }

  @Scheduled(fixedDelayString = "${netwatch.traffic.interval-ms:10000}", initialDelay = 3000)
  public void collect() {
    local.collect();
  }
}
