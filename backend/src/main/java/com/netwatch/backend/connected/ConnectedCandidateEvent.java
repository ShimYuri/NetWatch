package com.netwatch.backend.connected;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name="connected_candidate_events")
public class ConnectedCandidateEvent {
  @Id @GeneratedValue(strategy=GenerationType.IDENTITY) Long id;
  @OneToOne(fetch=FetchType.LAZY) @JoinColumn(name="candidate_id", nullable=false, unique=true) ConnectedCandidate candidate;
  Instant createdAt;
  protected ConnectedCandidateEvent() {}
  ConnectedCandidateEvent(ConnectedCandidate candidate) {
    this.candidate=candidate;
    createdAt=Instant.now();
  }
  ConnectedModels.Event response() {
    return new ConnectedModels.Event(id, candidate.id, candidate.ipAddress, createdAt,
        "새 장비 후보가 발견되었습니다: " + candidate.ipAddress
        + " · DHCP 변경·비공개 MAC으로 같은 기기가 다시 보일 수 있습니다.");
  }
}
