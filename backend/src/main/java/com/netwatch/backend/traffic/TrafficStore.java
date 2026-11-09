package com.netwatch.backend.traffic;

import static com.netwatch.backend.traffic.TrafficModels.*;

import com.netwatch.backend.device.*;
import com.netwatch.backend.websocket.CommittedMessagePublisher;
import java.time.Instant;
import java.util.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TrafficStore {
  private final TrafficRepository repository;
  private final DeviceRepository devices;
  private final TrafficRateCalculator rates;
  private final CommittedMessagePublisher publisher;

  public TrafficStore(
      TrafficRepository repository,
      DeviceRepository devices,
      TrafficRateCalculator rates,
      CommittedMessagePublisher publisher) {
    this.repository = repository;
    this.devices = devices;
    this.rates = rates;
    this.publisher = publisher;
  }

  @Transactional
  public List<Sample> record(long id, List<Observation> observations) {
    var device = devices.findActiveForUpdate(id).orElse(null);
    if (device == null) return List.of();
    List<Sample> result = new ArrayList<>();
    for (var o : observations) {
      var sample =
          repository.saveAndFlush(new TrafficMetric(device, o, rates.calculate(id, o))).response();
      result.add(sample);
      publisher.send("/topic/traffic", sample);
    }
    return result;
  }

  @Transactional(readOnly = true)
  public List<Sample> latest() {
    return repository.latest(PageRequest.of(0, 512)).stream().map(TrafficMetric::response).toList();
  }

  @Transactional(readOnly = true)
  public List<Sample> history(long id, int minutes) {
    if (devices.findByIdAndDeletedFalse(id).isEmpty())
      throw new ResponseStatusException(HttpStatus.NOT_FOUND, "장비를 찾을 수 없습니다.");
    return repository
        .history(id, Instant.now().minusSeconds(minutes * 60L), PageRequest.of(0, 2000))
        .stream()
        .map(TrafficMetric::response)
        .sorted(Comparator.comparing(Sample::counterAt).thenComparing(Sample::id))
        .toList();
  }
}
