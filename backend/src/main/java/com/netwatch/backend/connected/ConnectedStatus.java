package com.netwatch.backend.connected;

import com.netwatch.backend.connected.ConnectedModels.Status;
import java.time.Instant;

public final class ConnectedStatus {
  private ConnectedStatus() {}
  public static Status evaluate(boolean sameNetwork, boolean scopeAvailable, boolean local,
      Instant seen, Instant response, String ping, Instant now, boolean collectionFailed) {
    if (!sameNetwork || !scopeAvailable || collectionFailed) return Status.UNKNOWN;
    if (seen.isBefore(now.minusSeconds(900))) return Status.STALE;
    if (local) return Status.LOCAL;
    if ("RESPONDED".equals(ping) && response != null && !response.isBefore(now.minusSeconds(120)))
      return Status.RESPONDING;
    if ("ERROR".equals(ping)) return Status.UNKNOWN;
    return Status.OBSERVED;
  }
}
