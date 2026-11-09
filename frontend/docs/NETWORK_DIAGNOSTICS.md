# Network Diagnostics 구현 및 검증 · 2026-11-09

이후 실제 운영 전환에서 샘플 관제 제외·로컬 인터페이스 수집을 추가했습니다. 현재 상태와 64개 Backend/30개 Frontend 검증 결과는 [실제 로컬 관제 전환 기록](LIVE_LOCAL_NETWORK.md)을 참고하세요. 아래는 Diagnostics 기능을 도입한 당시의 기록입니다.

## 구현 범위

NetWatch Spring Boot가 실행되는 **Windows PC의 IPv4 연결**을 수동으로 검사합니다. 브라우저가 열린 다른 PC나 등록 장비 내부의 IP·DNS·라우팅 설정을 읽는 기능이 아닙니다. 기존 주기적 Monitoring과 별도로 실행하며 자동 장애 진단이나 대역 스캔을 하지 않습니다.

기존 `feat/device-pages`에서 개발했습니다. 시작 시 미커밋 변경은 DashboardPage의 이벤트 병합 함수 분리 한 건이었으며 그대로 보존했습니다. main 변경, push, merge, 사용자 파일 삭제, DB 초기화를 하지 않았습니다. 새로운 의존성은 추가하지 않았습니다.

## 기존 구조 분석과 재사용

| 영역 | 기존 상태 | 이번 확장 |
| --- | --- | --- |
| frontend/src/api, types, utils | Axios API, 타입·검증·계산 분리 구현 | diagnosticApi, diagnostics 타입·응답 검증 추가 |
| frontend/src/context, hooks | 공용 MonitoringProvider·STOMP 연결·재연결 구현 | 기존 연결 유지. 수동 진단은 REST 폴링 |
| frontend/src/pages, components | Dashboard·Devices·Detail·Alerts·React Flow·차트 구현 | Diagnostics 경로·사이드바·대시보드 최근 진단 요약 추가 |
| backend/device, monitoring | 장비 CRUD·Windows Ping·연속 실패·복구 구현 | PingCollector를 게이트웨이 검사에 재사용 |
| backend/metric, event, websocket | 실제 표본·품질·Alert 이력 저장 및 DB 커밋 후 전송 구현 | 기존 관제 표본을 보조 분석에만 사용 |
| backend/config | 일관된 API 오류 응답·H2 테스트 프로필 구현 | 진단도 동일 오류 응답·격리 테스트 사용 |
| 네트워크 진단 | 미구현 | 검사·규칙 분석·비동기 실행·저장·조회·UI 구현 |

기준 검증은 프론트엔드 20개 테스트·빌드·린트, 백엔드 31개 테스트 통과였습니다. 기존 토폴로지·장비 관리·차트·WebSocket을 재작성하지 않았습니다.

## 사용 방법

1. README의 Windows 실행 절차로 PostgreSQL, backend, frontend를 실행합니다. 이미 구버전 backend가 실행 중이라면 사용자가 해당 서버를 종료한 뒤 새 코드로 다시 실행해야 합니다.
2. 사이드바 **네트워크 진단** 또는 대시보드의 **진단 열기**로 이동합니다.
3. 검사 범위와 외부 TCP 대상·도메인을 확인합니다. 외부 연결 시도 및 로컬 주소·결과의 DB 저장 안내를 확인하고 체크합니다.
4. **진단 시작**을 누릅니다. 단계별 현재 검사와 먼저 완료된 결과를 확인합니다.
5. **실제 검사 결과**의 성공·응답 실패·확인 불가·생략을 확인하고, **원인 후보와 권장 점검**의 근거와 다음 행동을 구분해 읽습니다.
6. 최근 진단 이력을 선택하면 과거 결과를 조회합니다. `/diagnostics?session=1`처럼 특정 진단을 다시 열 수 있습니다.

화면은 최근 50건을 표시합니다. 더 이전 이력은 REST의 `before` 커서로 조회할 수 있으며, UI 페이지 이동은 후속 확장입니다. 자동 삭제 정책은 없습니다. 결과에는 로컬 IP·인터페이스·등록 장비의 이름/IP가 포함될 수 있으므로 실제 결과 파일이나 스크린샷을 공개 저장소에 올리지 마세요.

## 구조와 데이터 저장

```mermaid
flowchart LR
  UI[Diagnostics 화면] -->|POST approved=true| API[DiagnosticsController]
  API --> Service[DiagnosticsService / 단일 실행]
  Service --> Worker[시간 제한 검사 작업자]
  Worker --> Probe[SystemNetworkProbe]
  Probe --> Ping[기존 PingCollector]
  Worker --> Evidence[기존 실제 관제 표본]
  Service --> Store[DiagnosticStore / 검사별 트랜잭션]
  Store --> Analysis[DiagnosticAnalyzer / 규칙]
  Store --> DB[(PostgreSQL)]
  UI -->|GET 진행·결과·이력| API
```

- `diagnostic_sessions`: 실행 id·버전·시작/완료/제한 시각·실행 상태·종합 상태·범위·요약·현재 검사.
- `diagnostic_checks`: 세션별 순서가 있는 개별 검사 결과. 종류·대상·PASS/FAIL/UNKNOWN/SKIPPED·응답 시간·오류 코드·설명·상세·검사 시각.
- `diagnostic_findings`: 세션별 분석. category·description·evidence·recommendation.

개별 검사와 분석은 세션에 속한 JPA ElementCollection으로 관리합니다. 별도 독립 엔티티 id 대신 세션 id와 순서로 식별해 불필요한 모델을 늘리지 않았습니다. UTC Instant로 진단 시각을 저장하고 브라우저에서 로컬 시각으로 표시합니다. 기존 테이블의 데이터는 삭제하지 않으며 JPA update가 진단용 테이블을 추가합니다.

검사 사이에는 긴 DB 트랜잭션을 유지하지 않습니다. 각각 완료될 때 저장하므로 뒤의 검사나 서버에 문제가 생겨도 앞선 결과를 보존합니다. 완료 후 규칙 분석을 저장합니다. 정상 종료는 COMPLETED, 중단/전체 시간 초과는 INTERRUPTED이며 종합 상태는 HEALTHY(실패 미관측)·ATTENTION·INCONCLUSIVE입니다. HEALTHY도 전체 인터넷이나 모든 서비스가 정상임을 보장하지 않습니다.

재시작 전에 RUNNING으로 남은 진단은 저장된 전체 제한 시각이 지난 후 주기적으로 INTERRUPTED 처리합니다. 확인 주기 5초와 2초 여유 때문에 UI의 중단 표시에는 추가 지연이 있을 수 있습니다. 완료된 검사와 이력은 보존합니다. 실행 제한은 로컬 단일 backend 인스턴스를 기준으로 하며 여러 backend의 병행 운영은 지원하지 않습니다.

## 검사 방식과 제한

| 검사 | 방식 | 판정·제한 |
| --- | --- | --- |
| 인터페이스 | Java NetworkInterface, IPv4 주소/접두 길이·up·virtual | loopback 제외. 활성 IPv4 없음은 FAIL. IPv6 전용 연결의 장애를 의미하지 않음 |
| 기본 경로 | 고정 PowerShell Get-NetIPInterface/Get-NetRoute 읽기 명령 | 활성 IPv4 기본 경로의 RouteMetric+InterfaceMetric 최소값. 동순위·미확인·조회 오류는 게이트웨이 UNKNOWN |
| 게이트웨이 | 기존 Windows PingCollector 1회 | 응답은 PASS, 무응답은 FAIL, 수집기 오류는 UNKNOWN. 공유기 고장 확정 금지 |
| 외부 TCP | 설정된 IPv4/포트에 Socket.connect 1회 | 연결 성공만 확인. TLS/HTTP 검사 아님. 연결 거부/연결 타임아웃은 FAIL, 작업 제한·실행 오류는 UNKNOWN |
| 외부 ICMP | 설정으로 활성화한 경우에만 1회 Ping | 기본 SKIPPED. 대상의 ICMP 정책 때문에 실패할 수 있음 |
| DNS | InetAddress.getAllByName, IPv4 결과 | UnknownHostException은 조회 실패. 실행 오류/시간 제한은 UNKNOWN. JVM·OS 캐시·hosts·VPN 영향 가능 |
| 등록 장비 보조 분석 | 기존 최근 30초 이내 실제 Ping 표본 | 다른 장비가 응답하고 일부 장비가 OFFLINE+최신 무응답인 경우만 사용. 시연·수집 오류·오래된 표본·일시적 실패 제외 |

Windows 경로 출력은 인덱스·IPv4·숫자만 파싱하므로 표시 언어에 의존하지 않습니다. PowerShell 명령은 상수이고 사용자 입력이나 진단 대상 값을 명령문에 삽입하지 않습니다. 프로세스에는 대기 시간과 출력 읽기 크기 제한을 둡니다.

VPN의 `/1` 분할 경로, 더 구체적인 대상별 경로, 정책 기반 라우팅은 기본 경로와 다를 수 있습니다. 검사 소켓을 특정 NIC에 바인딩하지 않으므로 모든 검사가 표시된 기본 게이트웨이를 지나간다고 보장하지 않습니다. 서브넷은 CIDR 접두 길이로 표시합니다. 게이트웨이를 찾지 못했을 때 임의 주소를 생성하지 않습니다.

OS 이름 해석이 interrupt 후에도 남을 수 있어 DNS 전용 daemon 작업자 1개·대기열 0으로 제한합니다. 호출은 시간 제한 후 UNKNOWN으로 끝나며 남은 해석이 끝나기 전 추가 요청은 오류로 처리할 수 있습니다. 시스템 DNS 설정이나 캐시 정책은 변경하지 않습니다.

## 진단 규칙

| 관측 | 점검 구간·원인 후보 | 권장 행동 |
| --- | --- | --- |
| 활성 IPv4 인터페이스 없음 | 로컬 연결·IP 설정 | 어댑터·케이블·Wi-Fi·IP 설정 확인 |
| 기본 게이트웨이 Ping 무응답 | 게이트웨이 경로 또는 ICMP 정책 | 서브넷·연결·공유기·ICMP 제한 확인 |
| 게이트웨이 응답, 외부 TCP 실패 | 외부 대상·경로·WAN·정책 | 공유기 WAN·ISP·VPN·방화벽·대상 포트 확인 |
| 외부 IP TCP 성공, 이름 해석 실패 | 이름 해석 경로·도메인 설정 | DNS·hosts·도메인·VPN 확인 |
| 다른 실제 장비 응답, 특정 장비 연속 무응답 | 해당 장비 또는 그 경로 | 전원·케이블·방화벽 확인. 원격 내부 설정을 읽은 결과는 아님 |
| 게이트웨이 무응답, 외부 TCP 성공 | ICMP 정책 또는 다른 경로 가능성 | 상충 근거를 표시하고 추가 점검 |
| UNKNOWN 또는 완료된 검사가 없음 | 판단 근거 부족 | 수집 오류·시간 제한·실행 환경 확인 |

실제 검사 결과와 규칙 기반 원인 후보를 별도 섹션으로 표시합니다. AI 분석은 사용하지 않습니다. 단일 대상 실패를 전체 인터넷 장애로, ICMP 무응답을 장비 고장으로 단정하지 않습니다.

## 설정

`netwatch.diagnostics`의 Spring Boot 설정으로 관리합니다. 실제 비밀번호가 들어 있는 기존 application.yaml을 수정하거나 커밋할 필요 없이 환경 변수 또는 실행 인자로 덮어쓸 수 있습니다.

```yaml
netwatch:
  diagnostics:
    external-ip: 1.1.1.1
    external-port: 443
    dns-name: example.com
    external-icmp: false
    check-timeout-ms: 4000
    total-timeout-ms: 20000
    cooldown-ms: 30000
```

```powershell
# backend를 시작할 터미널에서 적용합니다. 신뢰할 수 있는 대상만 지정하세요.
$env:NETWATCH_DIAGNOSTICS_EXTERNALIP = '1.1.1.1'
$env:NETWATCH_DIAGNOSTICS_EXTERNALPORT = '443'
$env:NETWATCH_DIAGNOSTICS_DNSNAME = 'example.com'
cd D:\NetWatch\backend
.\gradlew.bat bootRun
```

IPv4·도메인 형식·포트·시간 범위를 시작 시 검증합니다. 검사 제한 100~10000ms, 전체 제한 1000~60000ms, 쿨다운 1000~3600000ms입니다. 요청 본문으로 대상이나 명령을 받지 않습니다. 동시 실행 1건, 기본 최소 시작 간격 30초입니다. 전체 네트워크 검사 시간이 소진되면 남은 검사를 생략하고 중단으로 기록합니다. DB 자체가 사용할 수 없는 상황에서는 결과 저장·조회도 실패할 수 있습니다.

서버 종료 시 세션/검사 executor, 진행 중 PowerShell 프로세스·TCP 소켓을 정리합니다. Ping 프로세스는 기존 PingCollector의 생명주기 정리를 함께 사용합니다. 어댑터 비활성화, IP·DNS 변경, 방화벽 수정, 공유기 재부팅은 하지 않습니다.

## API

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| GET | /api/diagnostics/config | 실행 범위·설정 대상·시간 제한 |
| POST | /api/diagnostics | JSON `{"approved":true}`. 202 + Location + 초기 세션 반환 |
| GET | /api/diagnostics?before=100 | 최근 최대 50건 요약. before는 선택적 id 커서 |
| GET | /api/diagnostics/{id} | 현재 진행·개별 결과·분석 |
| GET | /api/diagnostics/{id}/checks | 개별 검사 결과 |

확인 없는 실행/잘못된 JSON은 400, 없는 세션은 404, 진행 중 중복 실행은 409, 쿨다운 중 실행은 429입니다. POST는 자동 재시도하지 않습니다. 요청이 끊겼다면 실행 여부를 이력에서 먼저 확인해야 합니다.

기존 STOMP 연결을 추가 생성하지 않습니다. 페이지 이력/설정은 3초, 선택한 진행 중 진단은 1.5초 간격으로 조회하고 언마운트 시 요청·타이머를 정리합니다. 버전이 낮은 늦은 응답은 동일 진단의 최신 상태를 덮어쓰지 못합니다. 대시보드 최근 진단은 10초마다 조회합니다.

## 검증 결과

| 검증 | 결과 |
| --- | --- |
| Backend 전체 자동화 | **52개 통과**, H2 + Mock. 실제 PostgreSQL 초기화 없음 |
| Frontend 단위 테스트 | **25개 통과** |
| TypeScript/Vite build, ESLint | 통과 |
| 기존 Chrome 회귀 | **14개 흐름 통과**: CRUD·토폴로지·차트·Ping 품질·WebSocket 재연결·모바일 |
| Diagnostics Chrome Mock | **6개 흐름 통과**: 빈 이력·확인 전 차단·진행/완료·키보드 이력 선택·API 오류 복구·390px 화면 |
| 실제 PostgreSQL Chrome | **2개 읽기 전용 흐름 통과**: 실제 결과/분석 표시·새로고침 복원 |
| 실제 Windows 진단 1건 | 활성 인터페이스·게이트웨이 Ping·1.1.1.1:443 TCP·example.com 해석 성공. 외부 ICMP는 설정상 생략. 약 1.3초 |
| 실제 관제 보조 분석 | 일부 기존 실제 장비 무응답을 별도 점검 후보로 표시. 해당 장비의 실제 장애 원인은 확인하지 않음 |
| PostgreSQL 저장·재시작 | 세션·검사 6건·분석·시각·버전이 검증 서버 재시작 전후 완전히 동일 |

모든 부분 커밋은 실제 staged 트리 스냅샷으로 관련 검증을 수행했습니다. 사용자 Dashboard 변경을 테스트 성공의 전제로 삼지 않았습니다. Chrome 검증의 JavaScript 예외는 0건입니다. 제한된 실행 계정의 Chrome 디버그 응답 문제는 로컬 실행 권한으로 검증했습니다. 키보드 이벤트 도우미와 Vite HMR 소켓을 관제 소켓으로 세던 테스트 조건도 수정했습니다.

Mock 테스트는 활성 IPv4 없음, 게이트웨이 없음/ICMP 차단, 외부 TCP 실패·타임아웃, DNS 실패·검사 오류, 중복/쿨다운 요청, 전체 시간 제한, 중단된 이력 복구, 시연·오래된 관제 표본 제외를 포함합니다. 실제 어댑터를 끄거나 연결을 강제로 끊어 장애를 만들지 않았습니다. 실제 VPN 다중 어댑터·동순위 경로·서로 다른 Windows 표시 언어·ISP 장애·IPv6는 실환경 검증 범위에 포함하지 않습니다.

브라우저 재현 명령:

```powershell
# README의 H2 demo + Vite 실행 후: 외부 진단 API는 Mock으로 대체
npm.cmd run test:browser -- --diagnostics

# 실제 backend에서 진단 1건을 수동 완료한 후: 이력 읽기만 수행
# NETWATCH_FRONTEND_URL을 현재 Vite 주소로 설정합니다.
npm.cmd run test:browser -- --diagnostics-live
```

Mock 화면: [데스크톱](screenshots/diagnostics-desktop.png) · [모바일](screenshots/diagnostics-mobile.png). 실제 로컬 IP가 담긴 진단 결과/스크린샷은 Git에 넣지 않았습니다.

## 변경 파일과 커밋

- Backend 추가: `diagnostics/DiagnosticModels`, `DiagnosticProperties`, `NetworkProbe`, `SystemNetworkProbe`, `DiagnosticAnalyzer`, `DiagnosticSession`, `DiagnosticRepository`, `DiagnosticResponse`, `DiagnosticStore`, `MonitoringDiagnosticEvidence`, `DiagnosticsService`, `DiagnosticsController`.
- Backend 테스트: `diagnostics/DiagnosticAnalyzerTest`, `SystemNetworkProbeTest`, `DiagnosticsIntegrationTest`, `MonitoringDiagnosticEvidenceTest`.
- Frontend 추가: `types/diagnostics.ts`, `utils/diagnostics.ts`, `api/diagnosticApi.ts`, `pages/DiagnosticsPage.tsx`, `components/diagnostics/DiagnosticSummary.tsx`, `diagnostics.css`, `tests/diagnostics.test.mjs`.
- Frontend 수정: `App.tsx`, `components/layout/AppLayout.tsx`, `scripts/browser-smoke.mjs`.
- 문서: README·본 문서·개발 기록 최신 링크·Mock 스크린샷.

| 커밋 | 목적 |
| --- | --- |
| d0d051a | feat: 네트워크 진단 검사와 규칙 기반 분석 추가 |
| dee7fe8 | feat: 비동기 네트워크 진단과 검사 이력 API 구현 |
| 3da6bc5 | feat: 다크 테마 네트워크 진단 화면과 관제 연동 |
| f0f6011 | fix: 진단 종료 자원 정리와 미완료 결과 처리 강화 |
| e6b101b | test: 실제 진단 이력의 화면 표시와 복원 검증 |

문서 커밋 해시는 Git 이력에서 확인합니다. 미해결 자동화 테스트 실패는 없습니다. 범위 밖 작업은 IPv6·대상별 실제 출구 경로 추적·복수 외부 대상 교차 검증·이력 UI 페이지 이동·장기 보관 정책·SNMP/에이전트 진단입니다.

기술 근거: [Microsoft Get-NetRoute](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-netroute?view=windowsserver2025-ps), [경로와 인터페이스 메트릭](https://learn.microsoft.com/en-us/powershell/module/nettcpip/set-netipinterface?view=windowsserver2025-ps), [Java NetworkInterface](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/net/NetworkInterface.html), [Java InetAddress와 이름 해석 캐시](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/net/InetAddress.html).
