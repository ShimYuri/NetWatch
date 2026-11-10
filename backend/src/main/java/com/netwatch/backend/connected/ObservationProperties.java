package com.netwatch.backend.connected;

import jakarta.validation.constraints.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@Component @Validated @ConfigurationProperties(prefix="netwatch.observation")
public class ObservationProperties {
  @Min(30000) @Max(900000) private long intervalMs=120000;
  public long getIntervalMs(){ return intervalMs; }
  public void setIntervalMs(long value){ intervalMs=value; }
}
