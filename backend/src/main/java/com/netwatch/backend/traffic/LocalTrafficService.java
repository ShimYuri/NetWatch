package com.netwatch.backend.traffic;

import static com.netwatch.backend.traffic.TrafficModels.*;

import com.netwatch.backend.device.*;
import com.netwatch.backend.localnetwork.LocalNetworkInventory;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.stereotype.Service;

@Service
public class LocalTrafficService {
  private static final org.slf4j.Logger log =
      org.slf4j.LoggerFactory.getLogger(LocalTrafficService.class);
  private final DeviceRepository devices;
  private final LocalNetworkInventory network;
  private final LocalTrafficReader reader;
  private final TrafficStore store;
  private final TrafficRateCalculator rates;
  private final AtomicBoolean busy = new AtomicBoolean();

  public LocalTrafficService(
      DeviceRepository devices,
      LocalNetworkInventory network,
      LocalTrafficReader reader,
      TrafficStore store,
      TrafficRateCalculator rates) {
    this.devices = devices;
    this.network = network;
    this.reader = reader;
    this.store = store;
    this.rates = rates;
  }

  public void collect() {
    if (!busy.compareAndSet(false, true)) return;
    try {
      var local = devices.findByLocalBindingAndDeletedFalse("LOCAL_HOST").orElse(null);
      if (local == null || local.getCollectionMode() != CollectionMode.LOCAL_INTERFACE) return;
      try {
        var info = network.current();
        var rows = reader.read(info);
        if (rows.isEmpty()) throw new IllegalStateException();
        store.record(local.getId(), rows);
      } catch (Exception ex) {
        log.warn("로컬 트래픽 수집 실패: deviceId={} type={}", local.getId(), ex.getClass().getSimpleName());
        if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
        rates.forget(local.getId(), Source.LOCAL_OS);
        store.record(
            local.getId(),
            List.of(
                new Observation(
                    "local:unavailable",
                    "로컬 OS 통계 조회",
                    "UNKNOWN",
                    true,
                    false,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    64,
                    "unknown",
                    Instant.now(),
                    Source.LOCAL_OS,
                    "OS_COLLECTION_ERROR")));
      }
    } finally {
      busy.set(false);
    }
  }
}
