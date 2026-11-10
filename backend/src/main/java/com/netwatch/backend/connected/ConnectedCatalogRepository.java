package com.netwatch.backend.connected;
import java.util.Optional;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
public interface ConnectedCatalogRepository extends JpaRepository<ConnectedCatalog, Long> {
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select c from ConnectedCatalog c where c.id=1")
  Optional<ConnectedCatalog> lockCatalog();
}
