package com.netwatch.backend.connected;
import jakarta.persistence.*;
@Entity @Table(name="connected_catalog")
public class ConnectedCatalog {
  @Id Long id=1L;
  long revision;
  @org.hibernate.annotations.ColumnDefault("0") Long ignoredDiscoveryThrough=0L;
  protected ConnectedCatalog() {}
}
