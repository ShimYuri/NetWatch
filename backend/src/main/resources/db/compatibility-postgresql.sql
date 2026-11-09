-- Hibernate update는 기존 enum CHECK의 허용값을 갱신하지 않는다.
-- 수집 트랜잭션과 같은 devices → monitoring_events 순서로 잠가 병행 실행 시 교착을 피한다.
-- 기존 행을 삭제하지 않으며 실패 시 연결 종료와 함께 전체 변경이 롤백된다.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE IF EXISTS devices DROP CONSTRAINT IF EXISTS devices_status_check;
ALTER TABLE IF EXISTS devices ADD CONSTRAINT devices_status_check CHECK (status IN (
    'UNKNOWN', 'ONLINE', 'WARNING', 'CRITICAL', 'OFFLINE', 'COLLECTION_ERROR'
));
ALTER TABLE IF EXISTS devices DROP CONSTRAINT IF EXISTS devices_type_check;
ALTER TABLE IF EXISTS devices ADD CONSTRAINT devices_type_check CHECK(type IN ('ROUTER','SWITCH','SERVER','COMPUTER','UNKNOWN'));
ALTER TABLE IF EXISTS devices DROP CONSTRAINT IF EXISTS devices_collection_mode_check;
ALTER TABLE IF EXISTS devices ADD CONSTRAINT devices_collection_mode_check CHECK(collection_mode IN ('PING','LOCAL_INTERFACE','SIMULATION'));
ALTER TABLE IF EXISTS metric_history DROP CONSTRAINT IF EXISTS metric_history_data_source_check;
ALTER TABLE IF EXISTS metric_history ADD CONSTRAINT metric_history_data_source_check CHECK(data_source IN ('PING','LOCAL_INTERFACE','SIMULATION'));
ALTER TABLE IF EXISTS monitoring_events DROP CONSTRAINT IF EXISTS monitoring_events_data_source_check;
ALTER TABLE IF EXISTS monitoring_events ADD CONSTRAINT monitoring_events_data_source_check CHECK(data_source IN ('PING','LOCAL_INTERFACE','SIMULATION'));
ALTER TABLE IF EXISTS monitoring_events DROP CONSTRAINT IF EXISTS monitoring_events_event_type_check;
ALTER TABLE IF EXISTS monitoring_events ADD CONSTRAINT monitoring_events_event_type_check CHECK (event_type IN (
    'DEVICE_DOWN', 'CPU_HIGH', 'MEMORY_HIGH', 'LATENCY_HIGH',
    'PACKET_LOSS_HIGH', 'STATUS_CHANGED', 'COLLECTION_ERROR'
));
COMMIT;
