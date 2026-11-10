package com.netwatch.backend.connected;
import jakarta.persistence.*;
@Entity @Table(name="connected_catalog")
public class ConnectedCatalog {
  @Id Long id=1L;
  long revision;
  protected ConnectedCatalog() {}
}
