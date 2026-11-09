# NetWatch 개발 기록 · 2026-11-07

2026-11-09 샘플 비활성화·실제 공유기/PC 관제·DHCP·최종 64개 Backend/30개 Frontend 테스트 결과는 [실제 로컬 관제 전환 기록](LIVE_LOCAL_NETWORK.md)에 정리했습니다. 아래는 이전 단계의 기록입니다.

2026-11-09 Network Diagnostics의 구현·사용 방법·52개 백엔드/25개 프론트엔드 테스트·실제 Windows 진단 검증은 [진단 개발 기록](NETWORK_DIAGNOSTICS.md)에 정리했습니다.

2026-11-09 실제 수집 안정화·품질 통계·다크 UI·PostgreSQL 재시작 검증 결과는 [최신 개발 기록](REAL_MONITORING_DARK.md)에 별도로 정리했습니다. 아래 수치와 우선순위는 당시 기록입니다.

## 기준 상태

- Git 루트: D:\NetWatch.
- 현재 브랜치: feat/device-pages. feat/realtime-monitoring보다 장비 상세 기능이 최신이므로 브랜치를 전환하지 않았습니다.
- 작업 시작 시 DashboardPage.tsx에 이벤트 병합 함수를 공용 유틸리티로 옮긴 미커밋 변경이 있었습니다. 원본을 OS 임시 폴더 netwatch-handoff-20261107에 백업하고 공용 함수 사용을 유지했습니다.
- 기존 장비 목록/상세, Ping 상태 판정, 지표/이벤트 저장, WebSocket 구독, 차트를 확인했습니다.
- 초기 프론트엔드 빌드와 기존 상태 판정 테스트 6개가 통과했습니다.
- 기존 PostgreSQL에는 장비 4개, 지표 32,244개, 이벤트 5개가 있었습니다.

## 구현 순서와 변경 이유

1. DeviceRequest 검증, CRUD, 공통 예외 응답을 추가했습니다. 삭제는 기존 이력의 외래키와 데이터 보존을 위해 논리 삭제로 구현했습니다.
2. 운영 Ping과 시연 성능값을 collectionMode로 구분했습니다. 운영 Ping의 CPU/메모리/트래픽은 null을 유지합니다.
3. 기존 이벤트 엔티티를 확장하여 CPU/메모리/Ping 지연/패킷 손실 Alert, 복구와 상태 변경 이력을 기록합니다.
4. 수집 시각을 통일하고 DB 커밋 후 발행합니다. 장비별 트랜잭션과 행 잠금으로 수집과 관리 요청을 직렬화합니다.
5. 기존 useMonitoringSocket, LiveMetricChart, RecentEvents, StatusSummary를 개선했습니다. 앱 공용 연결과 재연결 REST 동기화, 잘못된 메시지 검증, 제한된 시계열 캐시를 적용했습니다.
6. Dashboard/Devices/Detail/Alerts와 세이지 그린·그레이 공통 레이아웃을 적용했습니다.
7. 운영 DB를 사용하는 기존 컨텍스트 테스트를 H2 프로필로 격리하고 API·시뮬레이션·WebSocket 회귀 테스트를 추가했습니다.

## 검증 기록

- 확장 후 프론트엔드 build, lint 통과.
- 프론트엔드 입력/메시지 검증·병합·캐시 제한 테스트 6개 통과.
- 첫 백엔드 검증: 기존 상태 판정 6개, Ping 3개, 컨텍스트 1개, API/시뮬레이션 통합 3개 통과.


## 후속 우선순위

1. 실제 SNMPv3/에이전트 성능 수집기.
2. 버전별 스키마 마이그레이션, 보관 정책, 페이지네이션.
3. 장비 수 증가에 대비한 수집 동시성 및 부하 테스트.
4. 공유 전 기존 DB 비밀번호의 환경 변수 이전과 Git 이력 검토.

## 최종 결과

| 항목 | 검증 결과 |
| --- | --- |
| Frontend | npm.cmd run build / lint / test 통과. 단위 테스트 6개 |
| Backend | Gradle test 19개 통과. 상태 판정 6개, 설정·손실 회귀 5개, Ping 3개, 컨텍스트 1개, API·시뮬레이션·WebSocket 통합 4개 |
| Chrome | 사용자 조작 검증 9개 항목 통과, JavaScript 예외 0개 |
| PostgreSQL 17.11 | 실제 기동과 재기동, 기존 장비/지표/이벤트/Alert 조회 API 200 |
| 기존 데이터 | 장비 4개, 지표 32,244개, 이벤트 5개 유지 |
| 신규 이벤트 저장 | 실제 PostgreSQL에 신규 종류 5개를 삽입한 뒤 ROLLBACK 성공. 기존 행 변경 없음 |
| 모바일 | 390px viewport == innerWidth, 문서 가로 넘침 없음 |
| Git | MVP 최초 개발 시 커밋 없음. 이후 사용자 승인으로 기능 단위 커밋 정리. push/merge 없음 |

브라우저 9개 항목: 초기 조회·소켓 연결, 장비 등록, 검색·수정·시나리오 반영, 상세 그래프·데이터 출처 표시, Alert 필터, 소켓 종료·재연결·REST 동기화, 잘못된 JSON 제외, 모바일 레이아웃, 삭제 확인과 목록 제외. 앱 소켓이 한 개만 유지되는 것도 확인했습니다. CRUD 조작은 운영 PostgreSQL을 변경하지 않는 H2 demo에서 수행했습니다.

서버 프로세스 강제 중단/재시작을 브라우저와 묶은 자동화, 대규모 장비 부하, 장기간 운영, 실제 SNMP 수집은 이번 검증에 포함하지 않았습니다. 연결 재검증은 앱 WebSocket을 종료한 뒤 자동 재연결하는 방식으로 수행했습니다.

## 발견한 문제와 해결

- 단일 초기 JS 번들 약 697kB 경고: 화면별 lazy 로딩으로 초기 약 350kB, 차트 약 369kB로 분리했습니다.
- Windows ping의 종료 코드 0인 도달 불가 응답: 실제 지연시간 응답도 확인하도록 수정했습니다. 외부 명령 대기 시간을 제한하고 남은 프로세스를 정리합니다.
- STOMP 단순 브로커의 구독 영수증 대기: 실제 메트릭 수신을 제한된 횟수 안에 확인하는 통합 테스트로 수정했습니다.
- React StrictMode 정리: force 옵션으로 이전 연결을 즉시 닫고 활성 앱 소켓 1개를 검증했습니다.
- 모바일 자동 축소: 표의 스크린리더용 숨김 레이블이 초기 containing block 밖으로 배치되어 innerWidth가 678px가 됐습니다. 스크롤 영역을 위치 기준으로 지정해 390px로 수정했습니다.
- 기존 PostgreSQL CHECK가 DEVICE_DOWN만 허용: JPA 이전 SQL 초기화에서 허용 이벤트 종류만 확장했습니다. 기존 행/테이블을 삭제하지 않습니다.
- 반복 기동 시 PostgreSQL DDL 오류: 타입 선언 안의 default를 별도 ColumnDefault 매핑으로 분리하고, 실제 재기동에서 DDL 오류가 없음을 확인했습니다.
- 기존 설정의 평문 비밀번호: 기존 파일은 변경하거나 추가 복제/커밋하지 않았습니다. 공유 전 별도 환경 변수 이전이 필요합니다.

## 주요 변경 파일

| 영역 | 수정·추가 파일 |
| --- | --- |
| 장비 CRUD | backend/device/Device, DeviceService, DeviceController, DeviceRepository, dto/DeviceRequest·DeviceResponse, CollectionMode, SimulationScenario |
| 수집 | backend/monitoring/PingCollector, DeviceMonitoringService, MonitoringScheduler, MonitoringSample, SimulationCollector, PerformanceAlertEvaluator |
| 지표·이벤트 | backend/metric 및 event 패키지의 기존 Entity/Repository/Service/DTO, LatestMetricController, AlertController |
| 메시지·검증 | backend/websocket/CommittedMessagePublisher와 기존 Publisher, config/ApiExceptionHandler |
| DB 호환 | backend/src/main/resources/application.properties, db/compatibility-postgresql.sql. 기존 application.yaml은 미수정 |
| 테스트 | backend/NetWatchIntegrationTest, monitoring/PingCollectorTest, application-test.yaml, build.gradle |
| 화면 | frontend/src/pages의 DashboardPage, DevicesPage, DeviceDetailPage, AlertsPage |
| 공통 UI | frontend/src/components/layout, devices, ui 및 기존 StatusSummary, LiveMetricChart, RecentEvents |
| 실시간 상태 | frontend/src/context, hooks/useMonitoringSocket.ts, utils/monitoringData.ts·monitoringEventUtils.ts |
| API·설정 | frontend/src/api, types, App.tsx, App.css, index.css, vite.config.ts, index.html, favicon.svg |
| 검증·문서 | frontend/tests/monitoring.test.mjs, scripts/browser-smoke.mjs, README.md, docs/DEVELOPMENT.md, docs/screenshots |

서버 소스 원본과 작업 시작 시 DashboardPage 원본은 OS 임시 폴더 netwatch-handoff-20261107에 보존했습니다. 검증용 서버는 작업 종료 시 정리합니다. 기존 PostgreSQL 서비스는 유지합니다.

## 기능 단위 커밋 적용

사용자 요청에 따라 Git 규칙을 루트 AGENTS.md에 추가하고, 기존 혼합 변경을 검증 가능한 커밋으로 분리했습니다. 설정·패킷 손실 회귀 테스트 5개를 추가했고 프론트엔드 IPv4 테스트는 메시지 테스트와 파일을 분리했습니다. 각 커밋 해시·메시지·검증 내용과 사용자 Dashboard 변경 보호 방식은 [COMMIT_HISTORY.md](COMMIT_HISTORY.md)에 정리했습니다.
