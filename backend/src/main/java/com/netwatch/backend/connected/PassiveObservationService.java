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
    var scope=discovery.scope();
    if (!approved || !ObservationPolicyView.allowed(scope) || !scope.fingerprint().equals(fingerprint))
      throw new ResponseStatusException(HttpStatus.CONFLICT,"현재 소유·관리하는 개인 LAN을 확인하고 다시 승인하세요.");
    tx.executeWithoutResult(status->{
      catalog.lockCatalog().orElseThrow();
      var p=policies.findById(1L).orElseGet(ObservationPolicy::new);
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
  @Scheduled(fixedDelayString="${netwatch.observation.interval-ms:120000}",initialDelay=10000)
  public void scheduled(){ if(scheduling) collect(); }

  public void collect() {
    if (!busy.compareAndSet(false,true)) return;
    try {
      var p=policies.findById(1L).orElse(null);
      if(p==null || !p.enabled) return;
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
