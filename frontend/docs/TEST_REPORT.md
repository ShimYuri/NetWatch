# 최종 통합 검증 보고서

검증일: **2026-11-12 KST**. 로컬 `feat/device-observation-history` 기준. 이전 보고서의 결과를 이번 실행 결과로 대체해 주장하지 않고, 아래 재실행 근거를 사용했다.

## 환경과 데이터 경계

- Windows, OpenJDK 21.0.12.1, Node 26.2.0/npm 11.13.0, Gradle Wrapper 9.7.1, PostgreSQL 17.11, Chrome headless CDP.
- 실제 관제는 공유기 PING 1대와 Windows PC LOCAL_INTERFACE 1대, 누적 후보 3개였다. 주소·MAC·사용자 이름을 공개 결과에 싣지 않는다.
- 단위/통합 테스트는 test 프로필 H2, SNMP는 loopback Agent와 Mock을 사용했다. 실제 공유기에 SNMP를 보내거나 장애를 유발하지 않았다.
- 사용자 `DashboardPage.tsx` 변경과 기존 crash/replay 로그 8개를 보존했다. 실제 staged 내용의 별도 `git archive` 작업 트리로 부분 커밋을 검증했다.
- 운영 DB에 샘플 장비를 생성·등록·수정·삭제하지 않았다. 실제 진단 1회와 수동 Neighbor 조회 1회는 실측 기록으로 저장했다. 자동 수집 중 생성되는 실제 기록은 유지했다.

## 결과 판정

PASS는 해당 실행 범위의 통과다. FAIL은 기대 동작 불충족, NOT_TESTED는 미실행/미지원 범위다. 기능의 일부가 PASS여도 미검증 장비/환경까지 정상이라고 확대하지 않는다.

| 기능·시나리오 | 결과 | 실행 근거와 경계 |
| --- | --- | --- |
| Dashboard 실제 상태·지연·빈 상태·노후화 | PASS | 실측 Chrome, H2 빈 화면, 재시작/시계 주입 |
| 실제 공유기 Ping·PC 인터페이스·실측/미지원 구분 | PASS | REST·실제 `/topic/metrics`, CPU/메모리 null 확인 |
| Device 등록·수정·삭제·중복 IP | PASS | H2 CRUD/HTTP 테스트. 실제 장비 삭제는 미실행 |
| RX/TX 속도·차트·공백·카운터 초기화 | PASS | 실측 차분 속도 62개 일치, TrafficRateTest/Mock |
| 실제 WAN 전체 트래픽 | NOT_TESTED | 로컬 PC 통계와 구분하며 공유기 SNMP 미설정 |
| Discovery 수동 Neighbor·저장·후보 등록 UI | PASS | 실제 수동 조회/소켓 및 H2 등록 흐름 |
| 능동 탐색 승인·범위·취소·중복/빈도 제한 | PASS | Mock/H2/경계 테스트. 실제 /24 탐색은 NOT_TESTED |
| 누적 후보·최초/최근 시각·이름·횟수·이력·알림 | PASS | 실제 후보 3개, 단위/H2/Chrome |
| 120초 자동 수동 관측·재시작 설정 유지 | PASS | 실제 최신 백엔드 재시작 후 수집 재개 및 ObservationHistoryTest |
| DHCP·비공개 MAC·MAC 없는 장비 | PASS | 격리 테스트. 실제 주소 변경 유발은 NOT_TESTED |
| Topology 선택·이동·저장·상태·관계 구분 | PASS | H2 14개 기본 브라우저 흐름 및 실측 2노드/임의 링크 없음 |
| 진단 인터페이스·게이트웨이·외부 TCP·DNS | PASS | 실제 실행·저장·재조회, 4개 실제 검사 PASS |
| 진단 외부 ICMP·장비 보조 분석 | NOT_TESTED | 실제 결과 SKIPPED: 외부 ICMP 비활성, 보조 분석 근거 부족 |
| 연속 실패·임계값·중복 방지·복구 이벤트 | PASS | H2/Mock/PingLifecycle/상태 판정. 실제 장애 유발 없음 |
| 알림 사용자 확인(acknowledgement) | NOT_TESTED | API/상태 모델 미구현. Connected의 기기 확인과 다름 |
| WebSocket 중단·재연결·REST 재동기화 | PASS | H2 소켓 종료 및 실제 8080 종료·재실행·단일 소켓 복구 |
| PostgreSQL 재시작 전후 장비·후보·진단 보존 | PASS | 실제 서버 재시작, ID/이름/최초 관측·저장 진단 비교 |
| 중복/역순 이벤트·오류·Loading/Empty | PASS | 프론트엔드 유틸리티 및 Chrome Mock 시나리오 |
| SNMPv3 인증·인터페이스·오류/Ping 분리 | PASS | loopback Agent 4개 + SNMP 통합 13개, UI Mock |
| 실제 SNMP 지원 장비·GAPD-7300 SNMP | NOT_TESTED | 실제 장비 미설정, 지원 여부 불명. Ping 유지 |
| SNMP CPU/메모리, SET | NOT_TESTED | 구현하지 않음 |
| 장기 부하·다중 인스턴스·대량 페이지 이동 | NOT_TESTED | 짧은 로컬 시연 범위. 단일 프로세스 가드만 존재 |

최종 실행에 남은 자동화 FAIL은 없다. NOT_TESTED는 정상 판정에 포함하지 않는다.

## 자동화·빌드 실행

| 실행 | 최종 결과 |
| --- | --- |
| Spring Boot/JUnit 전체 | **162 tests / 0 failures / 0 errors** |
| Gradle bootJar | PASS |
| Node 프론트엔드 전체 | **63 tests / 0 fail / 0 skipped** |
| `tsc -b && vite build` | PASS |
| ESLint | PASS |
| Chrome Mock Connected/Discovery/Traffic/Diagnostics | **6 + 5 + 4 + 6 = 21개 흐름 PASS** |
| Chrome H2 기본 CRUD/Topology/Alert/재연결 | **14개 흐름 PASS** |
| Chrome 실측 관제/트래픽/Connected/Discovery/이력/진단 | **5 + 3 + 3 + 2 + 1 + 2 = 16개 흐름 PASS** |
| 실제 백엔드 재시작·노후화/단일 재연결 | **2개 흐름 PASS** |
| 실제/격리 시연 캡처 | 6장 + 2장, 식별정보 마스킹·시각 검토 |
| 브라우저 JavaScript 예외 | 최종 모든 시나리오 **0건** |

백엔드 스위트의 주요 구성은 Connected 16 + ObservationHistory 18, Discovery 16 + Boundary 10 + NeighborParser 4, Diagnostics 8 + Analyzer 8 + Evidence 2 + Probe 3, SNMP 17, Traffic 16개다. 나머지 관제·등록·품질·정책·Context 테스트를 합해 162개다.

Windows 메모리를 고려해 검증용 임시 init script에서 Test JVM 256MB, CPU 2개, Gradle 192MB/worker 1개를 사용했다. 운영 빌드 파일이나 시스템 실행 정책은 변경하지 않았다. 명령 형태:

```powershell
# backend, reviewInit에는 아래 테스트 JVM 제한을 가진 로컬 임시 Gradle 스크립트를 지정
.\gradlew.bat --no-daemon --max-workers=1 "-Dorg.gradle.jvmargs=-Xmx192m -XX:ActiveProcessorCount=2" --init-script $reviewInit test bootJar

# frontend
npm.cmd test
npm.cmd run build
npm.cmd run lint
```

임시 init script의 내용은 다음과 같다.

```groovy
allprojects {
  tasks.withType(Test).configureEach {
    maxHeapSize = '256m'
    jvmArgs '-XX:ActiveProcessorCount=2', '-XX:TieredStopAtLevel=1'
  }
}
```

## 실측 실행 근거

REST 36건의 응답/경계를 확인했다. LOCAL_INTERFACE 장비의 Ping 품질 요청 400은 미지원 경계의 정상 응답이다. 미존재 장비 404와 잘못된 조회 기간 400도 확인했다. 실제 누적 카운터에서 계산한 RX/TX 속도 62개가 저장 속도와 허용 오차 내 일치했다.

최종 트래픽 조회에서 현재 기본 경로의 활성 Ethernet은 `OK`였다. 일부 비활성 VPN/가상 어댑터는 OS가 카운터를 제공하지 않아 `STATISTICS_UNAVAILABLE` 오류를 유지했고, 과거의 `OS_COLLECTION_ERROR` 및 사라진 인터페이스의 마지막 표본도 삭제하지 않고 반환했다. 따라서 실측 트래픽 PASS는 활성 인터페이스의 수집·계산·화면 검증을 뜻하며 모든 어댑터의 통계 지원을 뜻하지 않는다. 오류/오래된 표본을 0 Mbps나 현재 정상 값으로 보정하지 않았다.

2026-11-12 약 00:59 KST 실제 진단은 COMPLETED였고 INTERFACES/GATEWAY/EXTERNAL_TCP/DNS가 PASS였다. EXTERNAL_ICMP와 MONITORING은 SKIPPED였다. 같은 세션을 다시 조회해 저장 내용이 같음을 확인했다. 공유기의 SNMP 조회 상태는 NOT_CONFIGURED였고, 공유기 트래픽 이력은 비어 있었다. PC 통계로 이를 대체하지 않았다.

JDBC 읽기 전용 메타데이터로 PostgreSQL 17.11, 테이블 16개/인덱스 32개를 확인했다. 실제 API 장비 2개와 누적 후보 3개를 유지한 채 최신 JAR로 8080 백엔드를 재시작했다. 브라우저가 재연결 상태를 표시하고 마지막 장비를 유지한 뒤 REST로 동기화했으며 열린 소켓은 1개였다. 재시작 후 기본 120초 정책의 자동 수동형 관측도 재개됐다.

원본 결과는 로컬 임시 검증 디렉터리의 `backend.log`, JUnit XML, `frontend-*.log`, `browser-*.log`, `live-audit.json`, `schema-review.txt`, `restart-result.json`에 남겼다. 원본 API/로그에는 개인 네트워크 정보가 있어 Git에는 포함하지 않았다. 공개 결과는 이 보고서와 마스킹된 PNG/manifest로 제한했다.

최신 백엔드와 사용자가 실행 중인 5173 프론트엔드 조합에서도 실측 관제 5개 흐름을 마지막으로 재확인했다. 사용자 Dashboard 변경은 보존한 상태였다. 위 16개 흐름 유형의 재검증이며 추가 유형으로 중복 합산하지 않았다.

## 발견한 문제와 수정

| 초기 상태/실패 | 원인 | 수정·재검증 |
| --- | --- | --- |
| 백엔드 `::` 모든 주소에서 수신 | 기본 수신 주소가 Local-first 범위보다 넓음 | `server.address=127.0.0.1`, Vite 대상도 동일 IP. Context 회귀 및 실제 재시작 후 바인딩 PASS |
| 빈 DB만 확인하는 CRUD 도구 | 빈 운영 DB도 테스트 데이터 생성 위험 | API와 UI 대상 모두 loopback/test 프로필 확인 후 생성. 단위·H2 기본 흐름 PASS |
| Traffic Mock의 CDP Invalid InterceptionId | 화면 전환/AbortController로 취소된 요청의 식별자 만료를 JS 오류로 계산 | 정확한 CDP 코드/메시지만 구분, 다른 오류는 유지. 전체 Mock 재실행 PASS |
| 로컬 PC의 차트 0개라는 오래된 실측 검증 | 별도 OS 트래픽 차트가 추가됐는데 모든 Recharts를 금지 | Ping/가상 자원 차트만 없는지 확인. 실제 PC 트래픽·노드 상세 PASS |
| README의 오래된 트래픽 미지원 설명 | 초기 Ping 구현 시점의 설명과 최신 코드가 혼재 | 실제 지원 범위·미검증·실행 경로로 재작성 |

검증용 PowerShell의 종료 코드 조회/인코딩 문제는 임시 실행 스크립트를 수정하고 완결된 Chrome 결과·오류 로그·REST 후속 검사로 확인했다. 앱 오류로 판정하지 않았다.

## 남은 공개/운영 제한

기존 추적 YAML의 DB 비밀번호는 공개 전 제거·교체·이력 검토가 필요하다. 이번 변경에 민감 설정을 새로 포함하지 않았다. 개인 기여의 귀속, 실제 SNMP 지원, Wi-Fi 전체 접속/해제 시각, 장기간 부하, 보존 정책, 다중 인스턴스, 후보 수동 병합/분리, 알림 확인 API를 검증 완료로 주장하지 않는다. 운영 DB 초기화·실제 장애 유발·실제 장비 CRUD·실제 능동 스캔은 실행하지 않았다.

## 이번 커밋

변경 파일은 총 21개다.

- 백엔드: `src/main/resources/application.properties`, `src/test/java/com/netwatch/backend/BackendApplicationTests.java`.
- 프론트엔드: `vite.config.ts`, `scripts/browser-safety.mjs`, `scripts/browser-smoke.mjs`, `scripts/portfolio-browser-checks.mjs`, `tests/browser-safety.test.mjs`.
- 문서: `README.md`, `docs/ARCHITECTURE.md`, `docs/TEST_REPORT.md`, `docs/DEMO_GUIDE.md`, `docs/PORTFOLIO_NOTES.md`.
- 공개용 이미지: `docs/screenshots/portfolio/`의 PNG 8개와 `manifest.json`. 개별 이름·출처·해시는 manifest와 DEMO_GUIDE에 기록했다.

- `1244d0b` `fix: 로컬 관제 API 기본 수신 범위를 루프백으로 제한` — 설정/프록시 및 회귀 1개, 162개·bootJar·프론트엔드 빌드/린트 PASS.
- `6928911` `test: 통합 브라우저 검증 격리 보호와 비식별 시연 캡처 추가` — 도구/테스트 3개 추가, 63개·빌드/린트·Mock/실측/재연결 PASS.
- 문서·PNG 커밋 해시는 최종 Git 이력에서 확인한다. 원격 push/merge는 하지 않았다.
