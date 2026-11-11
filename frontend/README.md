# NetWatch

Windows에서 실행하는 Local-first 네트워크 관제 서비스입니다. 기존 React · TypeScript · Spring Boot · PostgreSQL · STOMP 구조를 유지합니다. 외부 서비스에 배포하지 않습니다.

운영 샘플 생성을 중단하고 실제 공유기·실행 PC를 관제하도록 전환했습니다. [실제 로컬 관제 전환 기록](docs/LIVE_LOCAL_NETWORK.md)에 백업·샘플 비활성화·동적 네트워크 정보·검증 결과를 정리했습니다.

현재 기본 화면은 다크 관제 UI입니다. 실제 장비 수집 안정화·측정 통계·데이터 신선도·검증 결과와 로컬 장비 테스트 절차는 [실제 관제 고도화 기록](docs/REAL_MONITORING_DARK.md)에 정리했습니다.

Network Diagnostics를 추가했습니다. 사용 방법·검사 범위·설정·아키텍처·검증 내역은 [네트워크 진단 개발 기록](docs/NETWORK_DIAGNOSTICS.md)을 참고하세요.

Network Discovery에서 현재 Windows 개인 LAN의 이웃 캐시를 조회하고, 선택한 후보만 관제 장비로 등록할 수 있습니다. 범위 승인 후 실행하는 제한적 ICMP 탐색도 제공합니다. [탐색 기능·범위 보호·검증 기록](docs/NETWORK_DISCOVERY.md)을 참고하세요.

Windows 실행 PC의 실제 인터페이스 트래픽과 승인된 SNMP 장비의 상세 관제를 추가했습니다. [실측 트래픽·SNMP 사용법과 검증 기록](docs/TRAFFIC_SNMP.md)에 설정, 지원 범위, 보안, 테스트 결과를 정리했습니다.

**Connected Devices**에서 기존 Discovery의 발견 후보를 지속적으로 관리할 수 있습니다. 이름·유형·연결 방식 메모·사용자 확인·발견 이력·새 후보 알림과 Dashboard 요약을 제공합니다. [사용 방법·상태 기준·검증 결과](docs/CONNECTED_DEVICES.md)를 참고하세요. 공유기 관리자 페이지나 SNMP에 의존하지 않으며, 전체 접속 단말 목록이나 연결 해제 상태를 추정하지 않습니다.

## 실시간 트래픽과 SNMP

- 실제 로컬 관제로 등록한 실행 PC의 OS 누적 카운터를 읽어 RX/TX 속도를 계산합니다. 기본 대기 간격은 10초이며 OS 조회 시간이 더해집니다. 실제 측정 시각 차이를 사용합니다.
- Dashboard와 장비 상세에서 장비·인터페이스·기간을 선택하여 수신/송신 속도와 누적량, 오류·폐기 카운터, 실시간 그래프를 확인합니다. 토폴로지의 선택 장비 패널에도 수집한 값만 표시합니다.
- 첫 표본·카운터 초기화·연결 중단·수집 공백은 0 Mbps로 채우지 않습니다. 로컬 PC 데이터는 공유기 전체 WAN 데이터가 아닙니다.
- SNMPv3 SHA-256/AES-128 authPriv를 지원합니다. 서버 프로필을 설정하고 장비 상세에서 명시적으로 승인해야 연결 테스트·주기 수집을 시작합니다. 자격 증명은 서버 로컬 환경에만 두며 API나 WebSocket에 포함하지 않습니다.
- GAPD-7300의 SNMP 지원은 확인되지 않았습니다. 기존 Ping을 유지하며 실제 공유기로 SNMP 요청을 보내지 않았습니다. 제조사 CPU·메모리 MIB는 수집 미지원입니다.
- 비밀값 없는 [SNMP 설정 예제](../backend/snmp.example.yaml)를 제공합니다. 예제는 자동으로 읽히지 않으며 실제 `snmp-local.yaml`은 Git에서 제외합니다.

## 네트워크 장비 탐색

- 사이드바 **네트워크 탐색**에서 동적으로 확인한 인터페이스·게이트웨이·사설망 범위를 확인합니다. 화면에 진입했다고 탐색이 실행되지는 않습니다.
- 기본 **이웃 캐시 조회**는 Windows `Get-NetNeighbor`를 읽으며 Ping을 보내지 않습니다. 캐시와 관측 시각은 현재 온라인 상태나 실제 마지막 통신 시각을 보장하지 않습니다.
- **능동 ICMP 탐색**은 현재 표시된 개인 네트워크 범위에 동의하고 실행한 경우에만 동작합니다. 최대 /24, 동시 4개 이하, 초당 4회 이하, 요청·전체 시간 제한과 취소를 적용합니다. 인터페이스·범위 변경 시 재승인이 필요합니다.
- 공인망·VPN·가상 어댑터·다른 서브넷·실행 PC·네트워크·브로드캐스트 주소를 능동 대상에서 제외합니다. 포트 검사와 SNMP 요청은 보내지 않습니다.
- 후보의 출처·응답·IP/MAC을 검토한 뒤 **관제 등록**으로 기존 등록 폼을 엽니다. 종류 미확인을 지원하며, 자동 등록·ONLINE 확정·장비 간 연결 추정은 하지 않습니다.
- 신규 장비는 기존 Ping 수집·이벤트·Dashboard·토폴로지·WebSocket을 사용합니다. IP 중복은 막되 같은 IP/MAC만으로 후보의 물리적 동일성을 확정하지 않습니다.
- 진행 중 화면을 이동해도 승인된 서버 작업은 계속됩니다. 중단하려면 취소 버튼을 사용하세요. 완료·부분 결과는 로컬 PostgreSQL 이력에 남습니다.

기존 서버가 이전 JAR로 실행 중이면 종료 후 최신 코드로 다시 실행해야 새 API가 적용됩니다. 8080 포트에 서버를 중복 실행하지 마세요.

## 네트워크 장애 진단

사이드바 **네트워크 진단**에서 backend가 실행되는 Windows PC의 IPv4 인터페이스·기본 게이트웨이·외부 TCP·DNS를 수동 검사합니다. 브라우저가 열린 다른 PC나 등록 장비 내부 설정을 진단하는 기능이 아닙니다.

- 외부 접속 대상과 로컬 이력 저장 안내를 확인한 뒤 진단을 시작합니다.
- 기본 대상은 `1.1.1.1:443`, 도메인은 `example.com`입니다. `netwatch.diagnostics` 설정으로 변경할 수 있으며 외부 ICMP는 기본 비활성화입니다.
- PASS·FAIL·UNKNOWN·SKIPPED 결과와 원인 후보·근거·권장 점검을 구분합니다. ICMP 무응답이나 단일 외부 대상 실패로 장비/인터넷 고장을 확정하지 않습니다.
- 동시 진단 1건, 기본 검사 제한 4초·전체 20초·시작 간격 30초입니다. 진행 상태는 REST로 조회하며 기존 관제 WebSocket을 추가 생성하지 않습니다.
- 검사 결과와 분석은 PostgreSQL에 저장합니다. 최근 50건과 진단별 상세를 조회하고, 대시보드에서 최근 진단으로 이동할 수 있습니다.
- IPv6·VPN 분할 경로의 정확한 실제 출구·DNS 캐시 없는 직접 질의는 지원하지 않습니다. 실제 설정 변경이나 대역 스캔을 수행하지 않습니다.

## 토폴로지 중심 관제

Dashboard에 React Flow 기반 토폴로지와 선택 장비 진단 패널을 추가했습니다. 노드 선택이 기존 성능 차트와 연동되며 WebSocket으로 장비 상태가 갱신됩니다. 배치 이동, 확대·축소, 수동 연결 편집과 브라우저 저장을 지원합니다.

점선은 사용자가 구성한 관계이며 실제 케이블이나 링크 상태의 측정 결과가 아닙니다. 연결과 배치는 현재 브라우저에만 저장됩니다. [분석 결과·고도화 단계·사용 방법](docs/PLATFORM_EVOLUTION.md)을 참고하세요.

## 실제 측정과 시뮬레이션

| 수집 모드 | 연결 상태 · 지연시간 · 손실률 | CPU · 메모리 · 트래픽 |
| --- | --- | --- |
| PING | Windows ping 명령의 실제 응답 | 측정하지 않음. null/측정 미지원 |
| LOCAL_INTERFACE | 로컬 연결·IPv4·기본 경로. 지연/손실은 측정 미지원 | 측정하지 않음. null/측정 미지원 |

운영 API·UI는 시뮬레이션 장비를 등록하거나 가상 성능을 생성하지 않습니다. 생성기와 초기 샘플은 test 소스의 H2 Fixture에만 있습니다. 실제 CPU/메모리/트래픽 수집에는 SNMP 또는 별도 에이전트가 필요하며 이번 범위에서는 측정 미지원입니다.

## 실행 환경

- Windows, Java 21, PostgreSQL 17
- Node.js 22.18 이상. 검증 환경은 Node.js 26.2.0 / npm 11.13.0입니다.
- Gradle은 backend의 Wrapper를 사용합니다.
- 기존 node_modules가 없다면 frontend에서 npm.cmd ci를 실행합니다.

## Windows 로컬 실행

PostgreSQL 서비스와 netwatch DB가 필요합니다. 기존 DB가 있다면 생성하거나 초기화하지 마세요.

```powershell
pg_isready -h localhost -p 5432
```

첫 번째 PowerShell:

```powershell
cd D:\NetWatch\backend
.\gradlew.bat bootRun
```

기본 백엔드 주소는 http://localhost:8080 입니다. 기존 application.yaml의 로컬 DB 연결 설정을 사용합니다. 새 환경에서는 Spring Boot 환경 변수로 접속 정보를 덮어쓸 수 있습니다. 비밀번호는 소스 코드에 추가하지 마세요.

```powershell
$env:SPRING_DATASOURCE_URL = 'jdbc:postgresql://localhost:5432/netwatch'
$env:SPRING_DATASOURCE_USERNAME = 'postgres'
$env:SPRING_DATASOURCE_PASSWORD = '<내 로컬 DB 비밀번호>'
```

두 번째 PowerShell:

```powershell
cd D:\NetWatch\frontend
npm.cmd run dev
```

브라우저에서 Vite가 출력한 주소(기본 http://127.0.0.1:5173)로 접속합니다. /api와 /ws는 Vite가 백엔드로 전달합니다. PowerShell 실행 정책 문제를 피하도록 npm.cmd를 사용합니다.

이미 실행 중인 개발 서버가 파일 변경 후에도 이전 화면 코드를 제공하면 해당 Vite 터미널을 Ctrl+C로 종료하고 다시 실행하세요. 이번 전환 후 실제 5173 주소에서도 최신 인터페이스 화면과 WebSocket을 검증했습니다.

서버는 각 터미널에서 Ctrl+C로 종료합니다. PostgreSQL의 기존 데이터는 유지됩니다.

빈 DB에서도 샘플 장비를 자동 등록하지 않습니다. Dashboard/Devices의 **실제 네트워크**에서 Windows가 관측한 주소·게이트웨이를 확인한 후 소유·관리 대상임을 체크하고 **실제 관제 대상 연결**을 누르세요. 게이트웨이는 ROUTER/PING, 실행 PC는 COMPUTER/LOCAL_INTERFACE로 연결합니다. 이미 등록한 게이트웨이는 ID·이력을 유지합니다.

DHCP로 PC 주소가 바뀌면 자동 재조회하여 같은 ID에 반영합니다. 게이트웨이가 바뀌면 기존 매핑 확인을 요청하며 자동으로 다른 주소에 Ping하지 않습니다. 실제 주소는 코드에 고정하지 않습니다. 추가 소유 장비는 기존 CRUD로 등록할 수 있습니다.

기동 시 JPA 스키마 업데이트에 앞서 장비 상태·이벤트 종류 CHECK 제약조건을 확장합니다. 수집 코드와 같은 devices → monitoring_events 순서로 잠그며 5초 잠금 대기 제한을 둡니다. 기존 행과 테이블은 삭제하지 않습니다. 새 측정 메타데이터 컬럼은 추가하며, 기존 이력은 보존합니다. 여러 버전의 서버를 상시 병행 운영하는 방식은 지원 범위가 아닙니다.

## 화면과 사용법

- **Dashboard**: 동적 로컬 네트워크 정보·실제 장비 상태·토폴로지·Ping 품질/로컬 인터페이스 이력·최근 이벤트.
- **Devices**: 장비 등록·수정·삭제, 이름/IP 검색, 종류·상태 필터, 상태·이름·IP·최근 응답 정렬.
- **Device Detail**: 기본 정보·마지막 정상 확인·연속 실패, 실제 Ping 품질·지연/손실 또는 로컬 인터페이스 이력, Alert와 상태 변경.
- **Alerts**: 심각도·상태·장비 필터, 장애 발생과 복구 이력.
- **Diagnostics**: 백엔드 Windows PC 수동 진단, 진행 상태·검사 결과·원인 후보·진단 이력.

장비를 등록할 때 IPv4를 검증하며 중복 IP는 409 응답으로 거부합니다. 삭제는 장비의 관측을 중단하는 논리 삭제입니다. 지표와 이벤트를 보존하고 기존 IP의 재등록을 막습니다. 복원 UI는 제공하지 않습니다.

소유·관리 권한이 있는 장비만 등록하세요. 방화벽에서 ICMP를 차단하면 서비스가 실행 중이어도 Ping 응답이 없을 수 있습니다. 실행 PC는 자기 자신에게 Ping하는 방식 대신 전용 로컬 인터페이스 수집을 사용합니다. 가상 시나리오는 H2 자동화 테스트에서만 사용합니다.

## 데이터와 실시간 처리

- 수집: 각 장비를 순차 관측한 뒤 기본 10초 대기. 전체 수집 시간만큼 실제 간격이 늘어납니다. H2 demo만 2초 간격입니다.
- 저장: 실제 Ping은 매 시도와 수집 오류, 로컬 PC는 매 인터페이스 관측을 기록합니다. WebSocket에는 매 수집 결과를 전송합니다.
- 지표 이력: 장비별 최근 60개. 메모리에서도 장비별 최대 60개 유지.
- 이벤트: REST에서 최근 최대 100개 조회, 프론트 공용 캐시 최대 200개 유지. 무제한 이력 탐색과 페이지 이동은 지원하지 않습니다.
- /topic/devices: 상태 변경. /topic/metrics: 수집 결과. /topic/events: Alert·복구·상태 이력. /topic/inventory: 장비 CRUD 변경.
- WebSocket 재연결 간격 3초, 연결 시도 제한 7초. 재연결하면 REST를 다시 조회합니다.
- DB 커밋 후 WebSocket을 발행합니다. JSON 형식과 수치 범위가 잘못된 실시간 메시지는 제외합니다.
- 같은 장비·같은 종류의 진행 중 Alert는 재생성하지 않습니다. 심각도 변경은 기존 이벤트를 갱신하고, 복구 시 종료 시각과 지속시간을 기록합니다.
- ONLINE은 응답 정상, OFFLINE은 연속 ICMP 무응답이며 장비 고장을 확정하지 않습니다. COLLECTION_ERROR는 수집기 자체 오류로 별도 표시합니다. 일시적 무응답도 확인 목록에 나타납니다.
- 소켓 연결과 장비별 데이터 신선도를 별도로 표시합니다. 표본이 30초 이상 갱신되지 않으면 중단으로 표시하며, 소켓 마지막 데이터 수신·REST 동기화·장비 마지막 측정 시각을 구분합니다.
- IP·수집 모드·시나리오 변경 시 새 관측 세션을 시작합니다. 기존 이력 행은 보존하고 현재 그래프·통계에서는 이전 세션을 제외합니다.
- Windows time<1ms 응답은 정수 ms 저장값 0으로 표현하며 화면은 `1 ms 미만`으로 안내합니다. 그래프의 0ms도 같은 의미입니다.
- 서버 중단 중 가짜 실패 표본을 생성하지 않습니다. 30초 넘는 관측 공백은 첫 새 표본에 기록하고 연속 실패/최근 손실 창을 다시 시작합니다. 오래된 표본은 통계·노드에서 최신 정상/장애로 확정하지 않습니다.
- 비활성 샘플의 행·지표·이벤트는 DB에 보존하지만 실제 관제 조회·Alert·새 진단 보조 분석에서는 제외합니다. 과거 진단은 당시 기록으로 남아 있습니다.

## 임계치 설정

기본값은 다음과 같습니다. application.yaml의 netwatch.monitoring 하위 설정 또는 Spring 환경 변수로 변경할 수 있습니다.

```yaml
netwatch:
  monitoring:
    enabled: true
    interval-ms: 2000
    metric-save-seconds: 10
    offline-failures: 3
    recovery-successes: 2
    performance-failures: 3
    performance-recoveries: 2
    cpu-warning: 80
    cpu-critical: 90
    memory-warning: 80
    memory-critical: 90
    latency-warning-ms: 100
    latency-critical-ms: 200
    packet-loss-warning: 1
    packet-loss-critical: 5
```

실시간 패킷 손실은 최근 최대 100회 실제 Ping 결과를 사용하고, 성능 판정은 최소 10회 표본 이후 적용합니다. 적은 표본에서는 계산 단위가 더 큽니다. 무응답 3회 연속이면 OFFLINE, 성공 2회 연속이면 복구합니다. 수집기 오류는 ICMP 실패에 포함하지 않습니다. CPU/메모리 Alert는 기존 시연 장비에만 적용합니다.

상세 화면의 기간별 품질은 최근 5·15·60분의 신규 실제 Ping 표본을 집계합니다. 성공률은 시간 기준 가동률이 아닌 `성공 / 유효 ICMP 시도`입니다. 수집 오류는 별도 건수이며 성공률·손실률의 분모에서 제외합니다. 측정하지 않은 값은 null/—입니다. 과거 간격 저장 행은 전체 시도 통계에 섞지 않으므로 업그레이드 직후에는 새 표본이 쌓일 때까지 데이터가 없을 수 있습니다.

## 테스트와 빌드

```powershell
cd D:\NetWatch\frontend
npm.cmd test
npm.cmd run lint
npm.cmd run build

cd D:\NetWatch\backend
.\gradlew.bat test --console=plain
```

백엔드 자동화 테스트는 test 프로필의 H2 메모리 DB를 사용합니다. 테스트에서는 자동 Ping과 초기 장비 등록을 끕니다. 테스트 프로필을 운영 실행에 사용하지 마세요.

## 격리된 브라우저 검증

운영 PostgreSQL 대신 휘발성 H2를 사용합니다. 두 터미널을 열어 실행합니다.

```powershell
# 터미널 1
cd D:\NetWatch\backend
.\gradlew.bat demo --console=plain
```

```powershell
# 터미널 2
cd D:\NetWatch\frontend
$env:NETWATCH_API_TARGET = 'http://127.0.0.1:18080'
npm.cmd run dev -- --strictPort
```

세 번째 터미널에서:

```powershell
cd D:\NetWatch\frontend
npm.cmd run test:browser
```

설치된 Chrome을 headless로 실행합니다. Chrome 경로가 다르면 NETWATCH_CHROME 환경 변수를 지정합니다. 테스트는 18080 포트의 빈 demo DB에만 데이터를 등록하며, 재실행 전 demo 서버를 종료하고 다시 시작하세요. 스크린샷 경로를 출력합니다.

검증 후 Vite를 종료하고 Remove-Item Env:NETWATCH_API_TARGET -ErrorAction SilentlyContinue로 시연용 프록시 설정을 해제하세요. 일반 실행은 기본 8080 백엔드를 사용합니다.

## API

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| GET / POST | /api/devices | 목록 / 등록 |
| GET / PUT / DELETE | /api/devices/{id} | 조회 / 수정 / 논리 삭제 |
| GET | /api/devices/{id}/metrics | 최근 60개 지표 |
| GET | /api/devices/{id}/quality?minutes=15 | 실제 Ping 기간별 품질. 1~1440분, 기본 15분 |
| GET | /api/metrics/latest | 활성 장비의 최근 저장 지표 |
| GET | /api/events | 최근 이벤트 |
| GET | /api/devices/{id}/events | 장비별 최근 이벤트 |
| GET | /api/alerts | Alert 조회. severity, status, deviceId 필터 |
| POST / GET | /api/diagnostics | 확인 후 비동기 진단 실행 / 최근 이력. POST 본문은 approved=true |
| GET | /api/diagnostics/config | 진단 범위·대상·시간 제한 |
| GET | /api/diagnostics/{id} | 진단 진행·개별 결과·분석 |
| GET | /api/diagnostics/{id}/checks | 개별 검사 결과 |
| GET | /api/local-network | Windows 인터페이스·주소·서브넷·게이트웨이·확인 시각 |
| GET | /api/local-network/mode | 운영/테스트 수집 기능 구분 |
| POST | /api/local-network/register | 확인한 현재 게이트웨이와 실행 PC를 실제 관제로 연결 |
| GET | /api/discovery/scope | 현재 탐색 범위·승인 식별값·실행 제한 |
| POST | /api/discovery/passive | 현재 범위 식별값으로 Windows 이웃 캐시 조회 |
| POST | /api/discovery/active | 명시적 승인·범위 식별값·정확한 CIDR로 제한적 ICMP 탐색 |
| GET | /api/discovery/sessions | 최근 탐색 30건. before 커서 지원 |
| GET | /api/discovery/sessions/{id} | 진행률·전체 관측·종료 상태 |
| POST | /api/discovery/sessions/{id}/cancel | 탐색 취소, 완료된 관측 보존 |
| GET | /api/traffic/latest | 활성 장비의 인터페이스별 최근 실측 트래픽 |
| GET | /api/devices/{id}/traffic?minutes=15 | 기간별 트래픽 이력, 최대 2000건 |
| GET | /api/devices/{id}/snmp | 프로필 준비·승인·SNMP 수집 상태, 비밀값 제외 |
| POST | /api/devices/{id}/snmp/enable | 현재 장비·범위 승인 후 연결 테스트·주기 수집 시작 |
| POST | /api/devices/{id}/snmp/test | 승인된 SNMP 연결 재검사 |
| DELETE | /api/devices/{id}/snmp | SNMP 수집 승인 해제, 이력 보존 |

에러는 timestamp, status, message, fieldErrors 구조로 응답합니다. 입력 오류 400, 미존재 장비 404, 중복 IP 409를 구분합니다.

## 포트폴리오 기술 설명

기존 코드에서 동작하던 Ping 수집, 상태 판정, 이벤트 복구, Recharts, STOMP를 확장했습니다. 메트릭은 수집 시각을 DB와 메시지에서 공유하여 중복을 병합합니다. 장비별 트랜잭션과 행 잠금으로 수집 중 수정/삭제의 충돌을 방지합니다. 경로별 lazy 로딩, 차트 memo, 장비 행 memo로 초기 번들과 변경 범위를 줄였습니다.

계층은 Controller → Service → Repository이며 운영 스택을 교체하지 않았습니다. H2는 운영 데이터와 테스트를 격리하기 위한 테스트 범위 의존성입니다.

## 현재 범위와 후속 개선

- 실제 성능 수집: SNMPv3 또는 로컬 에이전트를 별도 설계해야 합니다.
- Local-first MVP로 로그인, 외부 알림 전송, 공개 배포는 포함하지 않습니다.
- 대규모 관측을 위한 병렬 수집, DB 버전별 마이그레이션, 보관 기간 정책, 장기간 이력 페이지 이동은 후속 작업입니다.
- 기존 application.yaml에는 로컬 접속 정보가 남아 있습니다. 공유하거나 커밋하기 전에 비밀번호를 환경 변수로 이전하고 Git 이력 노출 여부를 점검해야 합니다. 커밋은 루트 AGENTS.md의 기능 단위 규칙을 따르며 push와 merge는 별도 승인 후에만 수행합니다.

## 검증된 화면

[다크 대시보드](docs/screenshots/dark-dashboard.png) · [모바일](docs/screenshots/dark-mobile.png) · [실제 Ping 상세](docs/screenshots/dark-ping-detail.png) · [장비 목록](docs/screenshots/dark-devices.png) · [Alerts](docs/screenshots/dark-alerts.png)

2026-11-09 실제 관제 전환 검증: 프론트엔드 테스트 **30개**, 백엔드 테스트 **64개**, 기존 Chrome H2 **14개**·Diagnostics Mock **6개**·실제 관제 **5개**·데이터 신선도/서버 재연결 **2개** 흐름 통과. 빌드·린트·운영 JAR 검증 통과, JavaScript 예외 0건. 실제 공유기 Ping, PC 인터페이스·경로, PostgreSQL 저장, 서버 재시작 후 ID·이력 보존, 정리 후 Diagnostics를 확인했습니다. 실제 장애·DHCP 변경은 강제하지 않고 Mock으로 검증했습니다. 최신 내용은 [실제 로컬 관제 전환 기록](docs/LIVE_LOCAL_NETWORK.md)을 참고하세요.

Network Discovery 검증: 백엔드 **94개**·bootJar, 프론트엔드 **38개**·빌드·ESLint, Chrome Mock **5개**·실제 이력 GET **2개** 흐름 통과. 실제 Windows 인터페이스·이웃 캐시 조회, PostgreSQL 저장, 검증 서버 재시작 후 관측 보존을 확인했으며 기존 Device를 등록·삭제하지 않았습니다. 실제 능동 LAN 탐색과 네트워크 장애 유발은 수행하지 않았습니다. 테스트·커밋·제한 사항은 [탐색 개발 기록](docs/NETWORK_DISCOVERY.md)에 정리했습니다.

실측 트래픽·SNMP 검증: staged Backend **123개** JUnit 테스트(단일 JVM), Frontend **47개**, bootJar·프론트엔드 빌드·ESLint 통과. Chrome Mock **4개**·실환경 조회 **3개**, 실제 OS 카운터와 저장 속도의 일치, PostgreSQL 이력 보존·재시작 기준점을 확인했습니다. SNMPv3는 loopback 테스트 Agent로 검증했으며 실제 공유기에 SNMP 요청을 보내지 않았습니다. Gradle 동시 테스트 JVM의 Windows 메모리 부족과 우회 검증 경로는 [개발 기록](docs/TRAFFIC_SNMP.md)에 구분했습니다.

## Git 작업 규칙

2026-11-11 관측 이력 보완: 사용자별 자동 수동 관측 주기(기본 120초, 30~900초)를 DB에 저장하고, 재시작·수집 실패 시에도 수집 간격을 유지합니다. staged 백엔드 **161개**·bootJar, 프론트엔드 **60개**·빌드·ESLint 및 Chrome 검증을 통과했습니다. [최신 분석·실측 결과와 수동 병합 검토](docs/DEVICE_OBSERVATION_HISTORY.md)를 참고하세요. 실행 중인 이전 백엔드는 새 소스로 재시작해야 주기 설정을 사용할 수 있습니다.

연결 장비 누적 이력 고도화: 백엔드 **155개**, 프론트엔드 **60개**, 빌드·ESLint·Chrome Mock/실측 조회를 검증했습니다. 기존 Discovery를 재사용한 2분 수동형 관측, 전체/최근 응답/과거/새 후보 탭, 기록 삭제 확인을 추가했습니다. 실제 검증 결과와 정확성 한계는 [관측 이력 개발 기록](docs/DEVICE_OBSERVATION_HISTORY.md)에 정리했습니다.

루트 [AGENTS.md](../AGENTS.md)에 기능별 테스트·커밋, 영문 타입과 한글 설명의 Conventional Commits, 사용자 변경 보호, 민감정보 제외와 원격 작업 승인 규칙을 기록했습니다. [커밋별 변경과 검증 내역](docs/COMMIT_HISTORY.md)에서 이번 정리를 확인할 수 있습니다. DashboardPage의 기존 사용자 함수 분리 변경은 미커밋 상태로 보존했습니다.
