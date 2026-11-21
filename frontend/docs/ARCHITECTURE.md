# NetWatch 아키텍처

기준: 2026-11-12 로컬 `feat/device-observation-history`. 원격 main의 상태를 가정하지 않는다. 문서의 경로는 `D:\NetWatch`를 기준으로 한다.

## 전체 구성

```mermaid
flowchart LR
  UI[React / TypeScript / Vite] -->|REST /api| API[Spring Boot Controllers]
  UI <-->|STOMP /ws| WS[Simple Broker /topic]
  API --> Services[관제·탐색·관측·진단 서비스]
  Scheduler[단일 실행의 주기 작업] --> Services
  Services --> OS[Windows Ping / 인터페이스 / OS 카운터]
  Services -->|승인된 장비만 읽기| SNMP[SNMP4J Manager]
  Services --> JPA[JPA Repository]
  JPA --> DB[(로컬 PostgreSQL)]
  JPA -->|커밋 성공 후 DTO| WS
  Test[격리 test 프로필] --> H2[(H2)]
```

Vite 기본 프록시는 `127.0.0.1:8080`, 백엔드 기본 수신도 `127.0.0.1`이다. 인증 서비스나 외부 SaaS에 장비 식별 정보를 보내는 구성은 없다. 공개 네트워크 운영을 전제로 한 접근 제어는 없으므로 루프백 경계를 유지해야 한다.

## 프론트엔드

`App.tsx`의 라우팅과 `AppLayout`이 공통 다크 테마·탐색·수집 시각을 제공한다. Dashboard, Devices/Detail, Alerts, Discovery, Connected Devices, Diagnostics가 별도 페이지로 구성된다.

- `MonitoringProvider`와 `useMonitoringSocket`: 단일 STOMP 연결, 장비·표본·이벤트 공유, 재연결 시 REST 재동기화. 요청 중 소켓 메시지를 버퍼링해 오래된 REST가 최신 상태를 덮어쓰지 않게 한다.
- `TrafficProvider`: 기존 소켓의 트래픽 토픽을 구독하고 출처/인터페이스별 차트를 공급한다. `TrafficPanel`은 `memo`, 차트 데이터는 `useMemo`를 사용한다.
- `ConnectedProvider`: 후보 버전/생성 시각으로 역순 응답을 방지하고 변경 메시지를 묶어 새 스냅샷을 조회한다. 15초 보완 폴링이 있다.
- Diagnostics는 진행 상태를 3초 간격 REST로 조회한다. 진단 화면 때문에 별도 WebSocket을 만들지 않는다.
- `src/utils`는 응답 검증, 표본 귀속, 시간·ID 기반 병합, 상태·관측 필터를 담당한다. UI가 모르는 값을 임의 0이나 정상으로 채우지 않는다.

실시간 Ping 차트는 최근 60개 표본, 공유 트래픽 상태는 최대 4,096개 표본으로 제한한다. 최근 이벤트 병합은 최대 200개다. 실제 부하 측정으로 병목이 확인되지 않아 아키텍처 변경이나 추가 최적화는 하지 않았다.

## 수집 및 상태 판정

| 작업 | 기본 실행/경계 | 저장과 오류 처리 |
| --- | --- | --- |
| Ping/PC 인터페이스 | 약 10초 fixed delay + 작업 시간, 장비별 트랜잭션 | `metric_history`, 장비 상태·연속 실패·이벤트. 수집 오류와 응답 없음 구분 |
| 로컬 트래픽 | 약 10초 + OS 조회 시간, AtomicBoolean 중복 방지 | `interface_traffic`. 실제 Counter timestamp 차분 |
| 자동 수동형 관측 | 기본 120초, 설정 30~900초, 5초마다 실행 가능 여부 확인 | 승인 fingerprint·시도/성공 시각 보존, 실패 시 기존 후보 유지 |
| 수동 Discovery | 캐시 조회 또는 별도 승인 ICMP, 현재 사설 인터페이스·경로 재검사 | 원본 세션/행과 누적 후보를 같은 트랜잭션으로 반영 |
| Diagnostics | 사용자 실행, 동시 1건, 기본 전체 20초·검사 4초·쿨다운 30초 | 세션·검사·원인 후보, 실제 실패/판단 불가/생략 구분 |
| SNMP | 명시적 등록/프로필/범위 승인, timeout·retry·인터페이스 수 제한 | `snmp_enrollments`, 인터페이스 표본. Ping 상태를 SNMP 실패로 바꾸지 않음 |

Ping은 기본 연속 실패 3회 후 OFFLINE, 응답 2회 후 복구를 판단한다. 지연 100/200ms, 손실 1/5% 등의 임계값은 설정 가능하다. 수집 공백 후 실패 연속치를 초기화하며, 열린 이벤트와 일부 관제 상태는 DB를 사용해 재시작 후 복구한다. 장비 무응답은 원인을 확정하는 진단이 아니다.

트래픽 속도는 `(현재 누적 바이트 - 직전 누적 바이트) / 실제 경과초`다. Mbps 변환에는 8/1,000,000을 사용한다. 첫 표본, 카운터 감소·epoch 변경, 30초 초과 공백에는 속도를 만들지 않는다. 32비트 카운터의 속도는 UNSUPPORTED로 처리한다. 연결 오류나 수집 중단을 0 Mbps로 연결하지 않는다. 로컬 PC 인터페이스와 공유기 WAN은 다른 관측이다.

SNMP는 v3 authPriv(SHA-256/AES-128), sysDescr/uptime, IF-MIB 목록·상태·64비트 카운터를 구현한다. 명시적으로 허용한 v2c만 읽기 지원하며 `public`을 자동 사용하지 않는다. SET은 구현하지 않았다. CPU/메모리 MIB 수집은 구현하지 않았다.

## 데이터 흐름

```mermaid
sequenceDiagram
  participant S as Scheduler/사용자 요청
  participant C as 기존 Collector/Service
  participant D as PostgreSQL
  participant W as Commit Publisher
  participant R as React Provider
  S->>C: 현재 범위·승인·동시 실행 확인
  C->>C: 실제 OS/ICMP/SNMP 읽기
  C->>D: 표본·상태·이벤트 저장
  D-->>W: 트랜잭션 커밋 성공
  W-->>R: /topic DTO
  R->>R: 검증·중복/역순 병합·차트 갱신
  Note over R,D: 소켓 재연결 시 REST로 최신 상태 재조회
```

`CommittedMessagePublisher`는 DTO를 미리 만들고 `afterCommit`에만 전송한다. 롤백된 기록은 정상 실시간 메시지로 발행하지 않는다.

| 토픽 | 내용 |
| --- | --- |
| `/topic/devices` | 장비 상태 변경 |
| `/topic/metrics` | 실제 Ping/인터페이스 관제 표본 |
| `/topic/events` | 발생·심각도·복구 이벤트 |
| `/topic/inventory` | 등록/수정/주소 갱신 등 목록 변경 |
| `/topic/traffic` | 출처·인터페이스·카운터·계산 상태 |
| `/topic/connected-devices` | 후보/이름/정책/삭제 등 변경 revision |

## PostgreSQL

2026-11-12 읽기 전용 JDBC 메타데이터 검사에서 **16개 테이블·32개 인덱스**를 확인했다. 운영 데이터를 초기화하지 않았다. 테스트는 H2에 격리한다.

```mermaid
erDiagram
  devices ||--o{ metric_history : measures
  devices ||--o{ monitoring_events : emits
  devices ||--o{ interface_traffic : collects
  devices ||--o| snmp_enrollments : configures
  discovery_sessions ||--o{ discovered_devices : records
  connected_candidates ||--o{ connected_observations : accumulates
  connected_candidates ||--o{ connected_candidate_events : notifies
  diagnostic_sessions ||--o{ diagnostic_checks : checks
  diagnostic_sessions ||--o{ diagnostic_findings : analyzes
```

추가 관리 테이블은 `connected_catalog`, `connected_observation_policy`, `connected_erasure_markers`다. Device/시간·관측 원본·세션·이벤트 등 기준 인덱스와 유일 제약이 있다. JPA `ddl-auto=update`와 기존 호환 SQL의 제약 완화가 현재 마이그레이션 방식이다. 버전별 Flyway/Liquibase 체계는 없으며, 운영 변경에는 백업과 별도 검토가 필요하다.

Discovery 원본은 세션에 귀속한다. Connected 후보는 세션과 별개로 저장하고 원본 관측 ID로 중복 통합을 막는다. 동일 자동 관측 상태는 횟수와 구간 끝 시각만 갱신한다. IP·MAC 하나로 동일 장비를 확정하지 않고, DHCP/비공개 MAC 후보와 사용자 지정 정보를 구분한다. 삭제는 별도 확인 및 버전 검사를 요구하고 실제 Device/관제 원본을 보존한다. 수동 병합·분리는 제공하지 않는다.

Topology 배치/관계는 PostgreSQL이 아닌 브라우저 localStorage에 저장된다. 등록된 Device만 노드로 사용하고 탐색 결과만으로 물리 링크를 생성하지 않는다.

## REST 구현 목록

| 영역 | 경로·메서드 요약 |
| --- | --- |
| Device | GET/POST `/api/devices`, GET/PUT/DELETE `/api/devices/{id}` |
| 관제 | GET `/api/metrics/latest`, `/api/devices/{id}/metrics`, `/quality`, `/events` |
| 이벤트 | GET `/api/events`, `/api/alerts` (필터·최근 이력) |
| 로컬 | GET `/api/local-network`, `/mode`, POST `/register` (승인) |
| 트래픽 | GET `/api/traffic/latest`, `/api/devices/{id}/traffic` |
| SNMP | GET/DELETE `/api/devices/{id}/snmp`, POST `/enable`, `/test` |
| Discovery | GET `/api/discovery/scope`, `/sessions`, `/sessions/{id}`; POST `/passive`, `/active`, `/sessions/{id}/cancel` |
| Connected | GET `/api/connected-devices`, `/{id}`, `/observation-policy`, `/deletion-preview`; PUT `/{id}`; POST `/sync`, `/{id}/register`, `/observation-policy`; DELETE `/{id}`, `/history`, `/observation-policy` |
| Diagnostics | GET `/api/diagnostics`, `/config`, `/{id}`, `/{id}/checks`; POST `/api/diagnostics` (승인) |

알림 acknowledgement, SNMP SET, 임의 PowerShell 실행, 포트 스캔 API는 없다.

## 보안과 운영 한계

로컬 네트워크 수집 명령은 상수이며 검증된 값만 전달한다. SNMP 비밀번호/커뮤니티는 응답·WebSocket·DB 메트릭에 포함하지 않는다. 기존 YAML의 추적된 DB 비밀번호는 공개 전 정리가 필요한 별도 문제다. 자동 수집 중복 방지는 단일 프로세스 기준이며 다중 인스턴스 분산 lease는 없다. 장기간 적재·보관 정책, 서버 페이지네이션과 대규모 부하는 미검증이다.
