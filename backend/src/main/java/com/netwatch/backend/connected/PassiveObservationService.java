package com.netwatch.backend.connected;

import com.netwatch.backend.discovery.*;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PassiveObservationService {
  private final DiscoveryService discovery;
  private final ConnectedInventory inventory;
  private final ConnectedCatalogRepository catalog;
  private final ObservationPolicyRepository policies;
  private final ObservationProperties properties;
  private final TransactionTemplate tx;
  private final AtomicBoolean busy=new AtomicBoolean();
  @Value("${netwatch.observation.scheduling-enabled:true}") boolean scheduling;
  public PassiveObservationService(DiscoveryService discovery, ConnectedInventory inventory,
      ConnectedCatalogRepository catalog, ObservationPolicyRepository policies,
      ObservationProperties properties, PlatformTransactionManager transactions) {
    this.discovery=discovery; this.inventory=inventory; this.catalog=catalog;
    this.policies=policies; this.properties=properties; tx=new TransactionTemplate(transactions);
  }
  public ObservationPolicyView view(){ return ObservationPolicyView.from(policies.findById(1L).orElse(null),discovery.scope(),properties); }
  public ObservationPolicyView enable(boolean approved,String fingerprint) {
    return enable(approved,fingerprint,null);
  }
  public ObservationPolicyView enable(boolean approved,String fingerprint,Integer intervalSeconds) {
    if(intervalSeconds!=null && (intervalSeconds<30 || intervalSeconds>900))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"관측 주기는 30~900초여야 합니다.");
    var scope=discovery.scope();
    if (!approved || !ObservationPolicyView.allowed(scope) || !scope.fingerprint().equals(fingerprint))
      throw new ResponseStatusException(HttpStatus.CONFLICT,"현재 소유·관리하는 개인 LAN을 확인하고 다시 승인하세요.");
    tx.executeWithoutResult(status->{
      catalog.lockCatalog().orElseThrow();
      var p=policies.findById(1L).orElseGet(ObservationPolicy::new);
      if(intervalSeconds!=null) p.intervalSeconds=intervalSeconds;
      p.enabled=true; p.fingerprint=fingerprint; p.cidr=scope.passiveCidr();
      p.grantId=UUID.randomUUID().toString(); p.approvedAt=Instant.now(); p.lastError=null;
      policies.save(p); inventory.notifyPolicy();
    });
    return view();
  }
  public ObservationPolicyView disable() {
    tx.executeWithoutResult(status->{
      catalog.lockCatalog().orElseThrow();
      policies.findById(1L).ifPresent(p->{p.enabled=false; p.grantId=UUID.randomUUID().toString();});
      inventory.notifyPolicy();
    });
    return view();
  }
  // 실행 여부만 5초마다 확인한다. OS 조회는 DB에 저장된 주기가 지난 경우에만 수행한다.
  @Scheduled(fixedDelay=5000,initialDelay=10000)
  public void scheduled(){ collect(true); }
  static boolean due(ObservationPolicy p,ObservationProperties properties,Instant now) {
    if(p==null || !p.enabled) return false;
    var previous=p.lastAttemptAt;
    if(p.lastSuccessAt!=null && (previous==null || p.lastSuccessAt.isAfter(previous))) previous=p.lastSuccessAt;
    return previous==null || !now.isBefore(previous.plusSeconds(ObservationPolicyView.intervalSeconds(p,properties)));
  }

  public void collect() { collect(false); }
  private void collect(boolean scheduled) {
    if(scheduled && !scheduling) return;
    if (!busy.compareAndSet(false,true)) return;
    try {
      var p=policies.findById(1L).orElse(null);
      if(p==null || !p.enabled || scheduled && !due(p,properties,Instant.now())) return;
      String grant=p.grantId;
      var scope=discovery.scope();
      if(!ObservationPolicyView.allowed(scope) || !scope.fingerprint().equals(p.fingerprint)) return;
      tx.executeWithoutResult(status->{catalog.lockCatalog().orElseThrow(); policies.findById(1L).filter(x->x.enabled && grant.equals(x.grantId)).ifPresent(x->x.lastAttemptAt=Instant.now());});
      try {
        var batch=discovery.readPassiveObservation(p.fingerprint);
        tx.executeWithoutResult(status->{
          catalog.lockCatalog().orElseThrow();
          var current=policies.findById(1L).orElse(null);
          // 읽는 동안 중지·초기화·재승인이 있었다면 결과를 버린다.
          if(current==null || !current.enabled || !grant.equals(current.grantId)) return;
          inventory.ingestPassive(batch.scope(),batch.observations());
          current.lastSuccessAt=Instant.now(); current.lastError=null;
        });
      } catch(Exception ex) {
        if(ex instanceof InterruptedException) Thread.currentThread().interrupt();
        String code=ex instanceof ResponseStatusException r && r.getStatusCode().value()==409 ? "DISCOVERY_BUSY_OR_SCOPE_CHANGED" : "PASSIVE_COLLECTION_FAILED";
        tx.executeWithoutResult(status->{catalog.lockCatalog().orElseThrow(); policies.findById(1L).filter(x->x.enabled && grant.equals(x.grantId)).ifPresent(x->x.lastError=code);});
      }
    } finally {busy.set(false);}
  }
}
