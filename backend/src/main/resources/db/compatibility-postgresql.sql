-- Hibernate ddl-auto:update는 기존 enum CHECK의 허용값을 갱신하지 않는다.
-- 행/테이블을 삭제하지 않고 기존 이벤트 종류 제약조건만 트랜잭션 안에서 확장한다.
BEGIN;
ALTER TABLE IF EXISTS monitoring_events
    DROP CONSTRAINT IF EXISTS monitoring_events_event_type_check;
ALTER TABLE IF EXISTS monitoring_events
    ADD CONSTRAINT monitoring_events_event_type_check CHECK (event_type IN (
        'DEVICE_DOWN', 'CPU_HIGH', 'MEMORY_HIGH', 'LATENCY_HIGH',
        'PACKET_LOSS_HIGH', 'STATUS_CHANGED', 'COLLECTION_ERROR'
    ));
ALTER TABLE IF EXISTS devices DROP CONSTRAINT IF EXISTS devices_status_check;
ALTER TABLE IF EXISTS devices ADD CONSTRAINT devices_status_check CHECK (status IN (
    'UNKNOWN', 'ONLINE', 'WARNING', 'CRITICAL', 'OFFLINE', 'COLLECTION_ERROR'
));
COMMIT;
