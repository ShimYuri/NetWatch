package com.netwatch.backend.discovery;

import com.netwatch.backend.device.DeviceType;
import com.netwatch.backend.discovery.DiscoveryModels.*;
import com.netwatch.backend.localnetwork.LocalNetworkInventory;
import com.netwatch.backend.monitoring.*;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.*;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DiscoveryService {
  private static final Logger log = LoggerFactory.getLogger(DiscoveryService.class);
  private final LocalNetworkInventory network;
  private final DiscoveryNetworkReader reader;
  private final PingCollector ping;
  private final DiscoveryStore store;
  private final DiscoveryProperties config;
  private final ExecutorService runner =
      Executors.newSingleThreadExecutor(r -> thread(r, "discovery-session"));
  private final ThreadPoolExecutor probes;
  private final ScheduledExecutorService watchdog =
      Executors.newSingleThreadScheduledExecutor(r -> thread(r, "discovery-deadline"));
  private volatile Run current;
  private boolean observing;
  private long lastStartedNanos;
  private volatile boolean closing;

  private static Thread thread(Runnable r, String name) {
    Thread t = new Thread(r, name);
    t.setDaemon(true);
    return t;
  }

  private static final class Run {
    final long id;
    final DiscoveryScope scope;
    final Mode mode;
    final AtomicBoolean cancelled = new AtomicBoolean();
    final AtomicBoolean timedOut = new AtomicBoolean();
    final List<Future<PingResult>> futures = new CopyOnWriteArrayList<>();
    final List<Attempt> pending = new CopyOnWriteArrayList<>();
    long nextActualPermit;
    volatile Thread worker;

    Run(long id, DiscoveryScope scope, Mode mode) {
      this.id = id;
      this.scope = scope;
      this.mode = mode;
    }
  }

  private record Attempt(String ip, Future<PingResult> future, long deadline) {}

  private static class Stopped extends RuntimeException {
    final State state;

    Stopped(State state, String message) {
      super(message);
      this.state = state;
    }
  }

  public DiscoveryService(
      LocalNetworkInventory network,
      DiscoveryNetworkReader reader,
      PingCollector ping,
      DiscoveryStore store,
      DiscoveryProperties config) {
    this.network = network;
    this.reader = reader;
    this.ping = ping;
    this.store = store;
    this.config = config;
    probes =
        new ThreadPoolExecutor(
            config.getConcurrency(),
            config.getConcurrency(),
            0,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(4),
            r -> thread(r, "discovery-ping"));
  }

  public DiscoveryScope scope() {
    return DiscoveryScope.from(network.current());
  }

  public synchronized DiscoveryResponse start(
      Mode mode, String fingerprint, String cidr, boolean approved) {
    if (closing) throw problem(HttpStatus.SERVICE_UNAVAILABLE, "탐색 실행기가 종료 중입니다.");
    if (current != null || observing) throw problem(HttpStatus.CONFLICT, "이미 진행 중인 탐색이 있습니다.");
    int cooldown = mode == Mode.ACTIVE ? config.getCooldownMs() : 3000;
    if (lastStartedNanos != 0
        && System.nanoTime() - lastStartedNanos < TimeUnit.MILLISECONDS.toNanos(cooldown))
      throw problem(HttpStatus.TOO_MANY_REQUESTS, "탐색 간격 제한입니다. 잠시 후 다시 실행하세요.");
    var scope = scope();
    if (!scope.passiveAllowed() || !scope.fingerprint().equals(fingerprint))
      throw problem(HttpStatus.CONFLICT, "인터페이스 또는 서브넷이 변경됐거나 허용되지 않습니다. 범위를 다시 확인하세요.");
    if (mode == Mode.ACTIVE
        && (!approved || !scope.activeAllowed() || !Objects.equals(scope.activeCidr(), cidr)))
      throw problem(HttpStatus.BAD_REQUEST, "현재 사설망 범위를 명시적으로 승인해야 합니다.");
    var created = store.create(mode, scope, config);
    var run = new Run(created.id(), scope, mode);
    current = run;
    lastStartedNanos = System.nanoTime();
    runner.submit(() -> execute(run));
    return created;
  }

  public synchronized DiscoveryResponse cancel(long id) {
    var saved = store.get(id);
    if (saved.state() != State.RUNNING && saved.state() != State.CANCELLING) return saved;
    Run run = current;
    if (run == null || run.id != id) {
      store.finish(id, State.INTERRUPTED, "현재 실행기에 없는 이전 탐색입니다. 저장된 결과를 보존했습니다.");
      return store.get(id);
    }
    store.cancelling(id);
    run.cancelled.set(true);
    run.futures.forEach(f -> f.cancel(true));
    if (run.worker != null) run.worker.interrupt();
    return store.get(id);
  }

  private void execute(Run run) {
    run.worker = Thread.currentThread();
    long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(config.getTotalTimeoutMs());
    State end = State.COMPLETED;
    String message = "탐색 관측을 저장했습니다. 후보를 검토한 후 관제에 등록하세요.";
    ScheduledFuture<?> alarm =
        watchdog.schedule(
            () -> {
              if (current == run) {
                run.timedOut.set(true);
                run.futures.forEach(f -> f.cancel(true));
                if (run.worker != null) run.worker.interrupt();
              }
            },
            config.getTotalTimeoutMs(),
            TimeUnit.MILLISECONDS);
    try {
      check(run, deadline);
      store.append(run.id, baselines(run));
      if (run.mode == Mode.PASSIVE) {
        store.message(run.id, "Windows 이웃 캐시를 조회하고 있습니다. 응답 검사를 전송하지 않습니다.");
        var neighbors = neighborObservations(run.scope);
        check(run, deadline);
        store.append(run.id, neighbors);
      } else scan(run, deadline);
      check(run, deadline);
    } catch (Stopped stopped) {
      end = stopped.state;
      message = stopped.getMessage();
    } catch (InterruptedException | CancellationException ex) {
      end =
          run.timedOut.get()
              ? State.TIMED_OUT
              : run.cancelled.get() ? State.CANCELLED : State.INTERRUPTED;
      message = "탐색이 중단됐습니다. 이미 저장한 결과와 미검사 개수를 확인하세요.";
    } catch (Exception ex) {
      log.warn("장비 탐색 실패: session={} type={}", run.id, ex.getClass().getSimpleName());
      end = State.FAILED;
      message = "Windows 조회 또는 탐색 결과 저장에 실패했습니다. 완료된 관측은 보존합니다.";
    } finally {
      alarm.cancel(false);
      run.futures.forEach(f -> f.cancel(true));
      probes.purge();
      boolean interrupted = Thread.interrupted();
      // 취소 직전에 끝난 배치의 결과도 버리지 않는다. 아직 끝나지 않은 요청은 미검사로 남긴다.
      for (var attempt : run.pending)
        if (attempt.future().isDone() && !attempt.future().isCancelled()) {
          try {
            store.append(run.id, List.of(observation(attempt.ip(), attempt.future().get())));
          } catch (Exception ex) {
            log.warn("완료 관측 보존 실패: session={}", run.id);
          }
        }
      if (run.cancelled.get()) {
        end = State.CANCELLED;
        message = "사용자가 탐색을 취소했습니다. 미응답/미검사는 장비 부재를 의미하지 않습니다.";
      }
      try {
        store.finish(run.id, end, message);
      } catch (RuntimeException ex) {
        log.error("탐색 종료 저장 실패: session={}", run.id, ex);
      }
      synchronized (this) {
        if (current == run) current = null;
      }
      if (interrupted) Thread.currentThread().interrupt();
    }
  }

  private List<Observation> baselines(Run run) { return baselines(run.scope); }

  private List<Observation> baselines(DiscoveryScope scope) {
    return List.of(
        new Observation(
            scope.network().ipv4(),
            null,
            "백엔드 실행 PC",
            DeviceType.COMPUTER,
            Method.LOCAL_INTERFACE,
            ResponseStatus.LOCAL_OBSERVED,
            null,
            null,
            scope.network().checkedAt(),
            "실제 로컬 인터페이스 관측입니다. 자기 Ping은 보내지 않았습니다.",
            null),
        new Observation(
            scope.network().gateway(),
            null,
            "기본 게이트웨이",
            DeviceType.UNKNOWN,
            Method.GATEWAY,
            ResponseStatus.UNTESTED,
            null,
            null,
            scope.network().checkedAt(),
            "기본 경로에 기록된 주소입니다. 이 행 자체는 응답 검사 결과가 아닙니다.",
            null));
  }


  private List<Observation> neighborObservations(DiscoveryScope scope) throws Exception {
    return reader.neighbors(scope).stream().map(n -> new Observation(n.ipAddress(),n.macAddress(),null,
        DeviceType.UNKNOWN,Method.NEIGHBOR_CACHE,ResponseStatus.CACHE_ONLY,n.neighborState(),null,
        Instant.now(),"캐시 조회 시각이며 현재 접속 상태를 보장하지 않습니다.",null)).toList();
  }

  public record PassiveBatch(DiscoveryScope scope,List<Observation> observations) {}
  public PassiveBatch readPassiveObservation(String fingerprint) throws Exception {
    synchronized(this) {
      if(closing || current!=null || observing) throw problem(HttpStatus.CONFLICT,"기존 탐색 또는 관측이 진행 중입니다.");
      observing=true;
    }
    try {
      var scope=scope();
      if(!scope.passiveAllowed() || !scope.fingerprint().equals(fingerprint) || scope.network().prefixLength()<24)
        throw problem(HttpStatus.CONFLICT,"승인한 개인 LAN 범위가 변경됐습니다.");
      if(!reader.interfaceMatches(scope)) throw problem(HttpStatus.CONFLICT,"인터페이스가 변경됐습니다.");
      DiscoveryRouteGuard.requireDefaultRoute(scope,reader.routes());
      var rows=new ArrayList<Observation>(baselines(scope));
      rows.addAll(neighborObservations(scope));
      if(!reader.interfaceMatches(scope) || !scope.fingerprint().equals(scope().fingerprint()))
        throw problem(HttpStatus.CONFLICT,"조회 중 네트워크가 변경됐습니다.");
      DiscoveryRouteGuard.requireDefaultRoute(scope,reader.routes());
      return new PassiveBatch(scope,rows);
    } finally { synchronized(this){observing=false;} }
  }

  private void scan(Run run, long deadline) throws Exception {
    List<String> targets =
        Ipv4Subnet.parse(run.scope.activeCidr()).targets(run.scope.network().ipv4());
    long nextPermit = 0;
    for (int offset = 0; offset < targets.size(); offset += config.getConcurrency()) {
      check(run, deadline);
      store.message(run.id, "승인된 직접 연결 경로를 확인하고 제한된 ICMP를 전송합니다.");
      try {
        var routes = reader.routes();
        DiscoveryRouteGuard.requireDefaultRoute(run.scope, routes);
        DiscoveryRouteGuard.requireOnLink(run.scope, routes);
      } catch (IllegalArgumentException ex) {
        throw new Stopped(State.NETWORK_CHANGED, ex.getMessage() + " 탐색 승인을 다시 받아야 합니다.");
      }
      check(run, deadline);
      List<Attempt> batch = new ArrayList<>();
      for (String ip :
          targets.subList(offset, Math.min(offset + config.getConcurrency(), targets.size()))) {
        check(run, deadline);
        long wait = nextPermit - System.nanoTime();
        if (wait > 0) TimeUnit.NANOSECONDS.sleep(wait);
        check(run, deadline);
        nextPermit =
            System.nanoTime() + TimeUnit.SECONDS.toNanos(1) / config.getRequestsPerSecond();
        Future<PingResult> future =
            probes.submit(
                () -> {
                  synchronized (run) {
                    check(run, deadline);
                    long pause = run.nextActualPermit - System.nanoTime();
                    if (pause > 0) TimeUnit.NANOSECONDS.sleep(pause);
                    check(run, deadline);
                    run.nextActualPermit =
                        System.nanoTime()
                            + TimeUnit.SECONDS.toNanos(1) / config.getRequestsPerSecond();
                  }
                  return ping.ping(ip);
                });
        run.futures.add(future);
        var attempt =
            new Attempt(
                ip,
                future,
                Math.min(
                    deadline,
                    System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(config.getProbeTimeoutMs())));
        batch.add(attempt);
        run.pending.add(attempt);
      }
      for (var attempt : batch) {
        PingResult result;
        try {
          result =
              attempt
                  .future()
                  .get(Math.max(0, attempt.deadline() - System.nanoTime()), TimeUnit.NANOSECONDS);
        } catch (TimeoutException ex) {
          attempt.future().cancel(true);
          result = PingResult.error("PROBE_TIMEOUT");
        } catch (ExecutionException ex) {
          if (ex.getCause() instanceof Stopped stopped) throw stopped;
          result = PingResult.error("PROBE_ERROR");
        }
        store.append(run.id, List.of(observation(attempt.ip(), result)));
        run.pending.remove(attempt);
        run.futures.remove(attempt.future());
      }
    }
  }

  private Observation observation(String ip, PingResult result) {
    var status =
        result.collectionError() != null
            ? ResponseStatus.ERROR
            : result.reachable() ? ResponseStatus.RESPONDED : ResponseStatus.NO_RESPONSE;
    return new Observation(
        ip,
        null,
        null,
        DeviceType.UNKNOWN,
        Method.ICMP,
        status,
        null,
        result.latencyMs(),
        Instant.now(),
        result.collectionError() != null
            ? "수집 오류 또는 시간 제한으로 확인할 수 없습니다."
            : result.reachable()
                ? "해당 시각 ICMP 응답이 있습니다. 관제 ONLINE 상태로 자동 등록하지 않습니다."
                : "ICMP 응답을 받지 못했습니다. 장비 부재·고장으로 확정하지 않습니다.",
        result.collectionError());
  }

  private void check(Run run, long deadline) {
    if (run.timedOut.get()) throw new Stopped(State.TIMED_OUT, "전체 탐색 제한 시간이 지났습니다.");
    if (closing || run.cancelled.get() || Thread.currentThread().isInterrupted())
      throw new Stopped(
          run.cancelled.get() ? State.CANCELLED : State.INTERRUPTED, "탐색 실행을 중단했습니다.");
    if (System.nanoTime() >= deadline)
      throw new Stopped(State.TIMED_OUT, "전체 탐색 제한 시간이 지났습니다. 저장된 결과와 미검사 개수를 확인하세요.");
    boolean sameInterface;
    try {
      sameInterface = reader.interfaceMatches(run.scope);
    } catch (Exception ex) {
      sameInterface = false;
    }
    if (!sameInterface)
      throw new Stopped(State.NETWORK_CHANGED, "인터페이스 또는 서브넷이 바뀌어 중단했습니다. 현재 범위에 다시 승인해야 합니다.");
  }

  private ResponseStatusException problem(HttpStatus status, String message) {
    return new ResponseStatusException(status, message);
  }

  @Scheduled(fixedDelay = 5000)
  public void expire() {
    store.expire();
  }

  @PreDestroy
  public void close() {
    closing = true;
    Run run = current;
    if (run != null) {
      run.futures.forEach(f -> f.cancel(true));
      if (run.worker != null) run.worker.interrupt();
    }
    runner.shutdownNow();
    probes.shutdownNow();
    watchdog.shutdownNow();
    try {
      runner.awaitTermination(2, TimeUnit.SECONDS);
    } catch (InterruptedException ex) {
      Thread.currentThread().interrupt();
    }
  }
}
