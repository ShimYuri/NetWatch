package com.netwatch.backend.connected;
import jakarta.persistence.*;
@Entity @Table(name="connected_erasure_markers")
public class ConnectedErasure {
  // IP/MAC 원문을 보관하지 않고 삭제된 과거 Discovery 관측의 재가져오기만 막는다.
  @Id @Column(length=64) String identityKey;
  long sourceThrough;
  protected ConnectedErasure() {}
  ConnectedErasure(String key,long through){ identityKey=key; sourceThrough=through; }
}
