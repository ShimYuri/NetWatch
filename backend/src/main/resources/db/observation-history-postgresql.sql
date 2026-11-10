-- 기존 행을 보존하면서 원본 Discovery ID가 없는 자동 관측도 허용한다.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE IF EXISTS connected_observations ALTER COLUMN source_observation_id DROP NOT NULL;
ALTER TABLE IF EXISTS connected_observations ALTER COLUMN session_id DROP NOT NULL;
COMMIT;
