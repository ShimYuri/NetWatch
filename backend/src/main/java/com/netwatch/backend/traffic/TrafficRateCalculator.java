package com.netwatch.backend.traffic;

import static com.netwatch.backend.traffic.TrafficModels.*;

import java.time.Duration;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class TrafficRateCalculator {
  private final Map<String, Observation> previous = new HashMap<>();

  public synchronized Rates calculate(long deviceId, Observation now) {
    String key = deviceId + "/" + now.source() + "/" + now.interfaceId();
    if (previous.size() > 4096) previous.clear();
    if (now.errorCode() != null
        || !now.connected()
        || now.rxBytes() == null
        || now.txBytes() == null) {
      previous.remove(key);
      return new Rates(
          null,
          null,
          now.errorCode() != null
              ? Status.ERROR
              : !now.connected() ? Status.DISCONNECTED : Status.UNSUPPORTED);
    }
    var before = previous.get(key);
    if (before != null && !now.counterAt().isAfter(before.counterAt()))
      return new Rates(null, null, Status.GAP);
    previous.put(key, now);
    if (now.counterBits() != 64) return new Rates(null, null, Status.UNSUPPORTED);
    if (before == null) return new Rates(null, null, Status.BASELINE);
    double seconds =
        Duration.between(before.counterAt(), now.counterAt()).toNanos() / 1_000_000_000d;
    // 재연결·재부팅·IF-MIB 불연속·카운터 감소는 새 기준점이다. 음수나 추정 속도를 만들지 않는다.
    if (before.counterBits() != now.counterBits()
        || !Objects.equals(before.epoch(), now.epoch())
        || now.rxBytes().compareTo(before.rxBytes()) < 0
        || now.txBytes().compareTo(before.txBytes()) < 0)
      return new Rates(null, null, Status.COUNTER_RESET);
    if (seconds > 30 || seconds <= 0) return new Rates(null, null, Status.GAP);
    return new Rates(
        now.rxBytes().subtract(before.rxBytes()).doubleValue() / seconds,
        now.txBytes().subtract(before.txBytes()).doubleValue() / seconds,
        Status.OK);
  }

  public synchronized void forget(long id, Source source) {
    previous.keySet().removeIf(k -> k.startsWith(id + "/" + source + "/"));
  }
}
