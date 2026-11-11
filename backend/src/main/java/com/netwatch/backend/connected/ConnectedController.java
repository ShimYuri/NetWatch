package com.netwatch.backend.connected;

import com.netwatch.backend.connected.ConnectedModels.*;
import com.netwatch.backend.device.DeviceType;
import com.netwatch.backend.device.dto.DeviceResponse;
import com.netwatch.backend.discovery.DiscoveryStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/connected-devices")
public class ConnectedController {
  private final ConnectedInventory inventory;
  private final DiscoveryStore discovery;
  private final PassiveObservationService passive;
  public ConnectedController(ConnectedInventory inventory, DiscoveryStore discovery, PassiveObservationService passive) {
    this.inventory=inventory; this.discovery=discovery; this.passive=passive;
  }
  public record Update(@Min(0) long version, @Size(max=100) String userName,
      @NotNull DeviceType deviceType, @NotNull Connection connectionType,
      @Size(max=1000) String notes, boolean confirmed) {}
  public record Registration(@AssertTrue boolean approved, @Min(0) long version) {}
  public record PolicyRequest(@AssertTrue boolean approved,@NotBlank @Size(max=64) String fingerprint, @Min(30) @Max(900) Integer intervalSeconds) {}
  public record DeleteRequest(@AssertTrue boolean approved,@Min(0) long version) {}
  public record ResetRequest(@AssertTrue boolean approved,@Min(0) long revision,@NotBlank String confirmation) {}
  @PostMapping("/observation-policy") public ObservationPolicyView enable(@Valid @RequestBody PolicyRequest r){return passive.enable(r.approved(),r.fingerprint(),r.intervalSeconds());}
  @GetMapping("/observation-policy") public ObservationPolicyView policy(){return passive.view();}
  @DeleteMapping("/observation-policy") public ObservationPolicyView disable(){return passive.disable();}
  @GetMapping("/deletion-preview") public DeletionPreview preview(){return inventory.deletionPreview();}
  @DeleteMapping("/{id}") public void delete(@PathVariable long id,@Valid @RequestBody DeleteRequest r){inventory.deleteRecord(id,r.version(),r.approved());}
  @DeleteMapping("/history") public void reset(@Valid @RequestBody ResetRequest r){inventory.resetHistory(r.revision(),r.approved(),r.confirmation());}
  public record Imported(int sessions, Long nextBefore) {}
  @GetMapping public Snapshot list() { return inventory.snapshot(); }
  @GetMapping("/{id}") public Detail detail(@PathVariable long id) { return inventory.detail(id); }
  @PutMapping("/{id}") public Detail update(@PathVariable long id, @Valid @RequestBody Update request) {
    return inventory.update(id,request);
  }
  @PostMapping("/{id}/register")
  public DeviceResponse register(@PathVariable long id, @Valid @RequestBody Registration request) {
    return inventory.register(id,request.approved(),request.version());
  }
  @PostMapping("/sync")
  public Imported sync(@RequestParam(required=false) Long before) {
    // 기존 저장 이력만 재사용한다. 이 API는 네트워크 요청이나 능동 탐색을 시작하지 않는다.
    var history=discovery.history(before);
    for (var session : history.reversed()) inventory.ingest(discovery.get(session.id()));
    return new Imported(history.size(), history.size()==30 ? history.getLast().id() : null);
  }
}
