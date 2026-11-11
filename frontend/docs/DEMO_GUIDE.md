# NetWatch 5분 시연 가이드

기준: 2026-11-12 Windows 로컬. 이 문서는 실제 관측과 격리된 장애 시나리오를 구분한다. 실측 화면에 임의 장비/지표를 추가하지 않는다.

## 시연 전 점검

1. PostgreSQL을 실행하고 기존 DB를 보존한다. README의 환경 변수와 Java 21/Node 요구사항을 확인한다. DB 비밀번호가 든 설정/JAR/로그를 화면 공유하거나 공개하지 않는다.
2. `backend`에서 `gradlew.bat bootRun`, `frontend`에서 `npm.cmd run dev`를 실행한다. 이미 8080/5173이 사용 중이면 해당 NetWatch 프로세스를 확인해 중복 실행을 피한다. 최신 기본 API 주소는 `127.0.0.1:8080`이다.
3. `http://127.0.0.1:5173`을 열어 실제 공유기·PC 두 장비와 REAL 출처를 확인한다. 장비가 없다면 로컬 등록 안내를 검토해 등록하며 다른 장비를 임의 생성하지 않는다.
4. 20~30초 동안 기다려 Ping과 두 번 이상의 OS 카운터를 확보한다. 첫 카운터의 속도 대기는 정상이다. 오래된 표본은 정상 값으로 설명하지 않는다.
5. Connected Devices의 승인 범위, 자동 관측 사용 여부/주기를 확인한다. 자동 관측은 백엔드가 켜져 있어야 한다. DHCP/인터페이스가 바뀌면 범위를 다시 확인한다.
6. 진단은 화면에 표시된 외부 TCP/DNS 대상과 이력 저장을 확인한 뒤 실행한다. 승인 없이 능동 /24 탐색을 하지 않는다. 시연 중 공유기 설정·실제 네트워크 연결을 끊지 않는다.
7. 공개 화면은 아래 마스킹된 PNG를 사용한다. 직접 화면 공유가 필요하면 브라우저 주소·장비명·MAC·IP·개인 메모와 DevTools를 확인한다.

이번 검증에서는 기존 백엔드를 최신 검증 JAR로 재실행하고 8080 루프백에서 동작시켰으며 기존 5173 프론트엔드는 유지했다. 백그라운드 JAR를 종료할 경우 포트의 PID와 실행 명령이 NetWatch인지 먼저 확인한다. 기존 Gradle 터미널을 닫는 것만으로 별도로 실행한 JAR가 종료되는 것은 아니다. 이후 보통의 재실행은 README의 `bootRun`을 사용하면 된다.

## 5분 진행표

| 시간 | 화면·조작 | 핵심 설명 |
| --- | --- | --- |
| 0:00~0:45 | Dashboard의 실제 장비·출처·마지막 시각 | 공유기는 ICMP, PC는 인터페이스 확인. 미측정/수집 오류/표본 노후화를 구분한다. |
| 0:45~1:30 | 공유기 상세 Ping, PC RX/TX 트래픽 | 지연·손실과 실제 OS 누적 카운터의 차분. PC 트래픽은 WAN 전체가 아니다. |
| 1:30~2:20 | Discovery와 Connected Devices | 캐시 조회·능동 탐색 승인 범위 안내. 전체/최근 응답/과거/새 후보, 최초/최근 시각과 이력·사용자 이름을 보여준다. |
| 2:20~3:00 | Topology 노드 선택·확대·상세 패널 | 등록된 관제 장비만 표시한다. 점선 관계는 사용자 구성이고 물리 링크 측정이 아니다. |
| 3:00~4:00 | Diagnostics 저장된 최근 세션 | 실제 인터페이스·게이트웨이·TCP·DNS 결과, SKIPPED와 원인 후보의 의미를 설명한다. |
| 4:00~5:00 | 실제 Alert Center와 격리 알림 캡처 | 실환경에 장애가 없으면 빈 상태가 정상이다. 격리 H2 캡처로 임계값/중복 방지/복구를 설명하고 실제 장애와 구분한다. |

시간이 부족하면 실제 능동 탐색을 실행하지 않고 승인·범위·취소 UI와 Mock 검증 근거를 설명한다. 이름 수정/관제 등록/기록 삭제는 기능을 소개만 하며 운영 기록을 시연 때문에 변경하지 않는다.

## 장애 없이 알림 시연하기

백엔드 별도 터미널:

```powershell
cd D:\NetWatch\backend
.\gradlew.bat --no-daemon --max-workers=1 demo
```

기존 `demo` 태스크는 **test 프로필/H2 메모리 DB/18080**을 사용한다. 운영 API를 이 포트로 옮기는 명령이 아니다. H2는 종료 후 사라진다. 샘플과 시뮬레이션 수집기는 test 소스에만 있다.

프론트엔드 별도 터미널:

```powershell
cd D:\NetWatch\frontend
$env:NETWATCH_API_TARGET = 'http://127.0.0.1:18080'
npm.cmd run dev -- --port 5186 --strictPort
```

검증 터미널:

```powershell
cd D:\NetWatch\frontend
$env:NETWATCH_FRONTEND_URL = 'http://127.0.0.1:5186'
node scripts/browser-smoke.mjs
node scripts/browser-smoke.mjs --portfolio-fixture
```

기본 브라우저 검증은 빈 H2에서만 실행한다. 테스트 프로필이 아닌 API/UI는 데이터 생성 전에 거절한다. 실제 loopback Ping 외에 문서용 TEST-NET 주소의 SIMULATION 장비를 생성해 등록/수정/삭제, WARNING/CRITICAL/DOWN, 복구·필터·소켓 종료/재연결을 검증한다. 테스트 실행을 반복하려면 H2 데모를 재시작한다. 로컬 실제 장비를 끊어서 알림을 만들지 않는다.

Mock 화면별 회귀를 실행하려면 같은 5186 대상에서 `--connected`, `--discovery`, `--traffic`, `--diagnostics`를 각각 사용한다. 이 모드는 HTTP/소켓 메시지를 테스트에서 공급한다. 실제 장비 결과가 아니다. 테스트 전용 Vite 터미널을 끝낸 뒤 `$env:NETWATCH_API_TARGET`과 `$env:NETWATCH_FRONTEND_URL`을 제거하거나 새 터미널을 사용해 실측 화면과 혼동하지 않는다.

## 공개용 캡처

| 파일 | 출처·설명 |
| --- | --- |
| [dashboard.png](screenshots/portfolio/dashboard.png) | 실제 장비 요약·범위·수집 정보 |
| [topology.png](screenshots/portfolio/topology.png) | 실제 2노드·선택 패널, 자동 물리 연결 없음 |
| [traffic.png](screenshots/portfolio/traffic.png) | 실제 LOCAL_OS RX/TX 및 관측 구간 |
| [connected-devices.png](screenshots/portfolio/connected-devices.png) | 실제 후보·이력 탭·관측 시각/횟수 |
| [diagnostics.png](screenshots/portfolio/diagnostics.png) | 실제 저장 진단의 PASS/SKIPPED |
| [alerts.png](screenshots/portfolio/alerts.png) | 실제 알림/이벤트 화면 |
| [demo-dashboard.png](screenshots/portfolio/demo-dashboard.png) | 격리 H2 시뮬레이션 대시보드 |
| [demo-alerts.png](screenshots/portfolio/demo-alerts.png) | 격리 H2 임계값 알림. 실제 장애 아님 |

캡처 도구는 API/DB를 수정하지 않고 DOM 표시의 IP(공인 포함), MAC, 이름, 인터페이스 ID를 가린다. 실시간 렌더링 뒤에도 마스킹을 재적용한다. 실제/시뮬레이션 배너와 [manifest](screenshots/portfolio/manifest.json)의 출처를 유지한다. 운영 원본 JSON/로그/실제 주소가 나온 이전 캡처를 공개용 파일에 섞지 않는다.

현재 실제 화면을 다시 캡처하려면 정상 실행한 로컬 프론트엔드를 지정하고 `node scripts/browser-smoke.mjs --portfolio`를 사용한다. 실제 장비와 저장 진단이 있어야 이번 검증과 같은 구성을 얻을 수 있다. 출력은 로컬 임시 경로이며 복사 전 마스킹과 출처를 다시 시각 검토한다.

## 예상 질문

**전체 Wi-Fi 접속자를 보여주나요?** 아니요. Neighbor·기존 Ping·승인 탐색에서 관측한 후보입니다. 공유기 관리자 명단을 조회하지 않습니다.

**왜 공유기 트래픽/CPU가 비어 있나요?** Ping으로 해당 값을 측정할 수 없습니다. 로컬 트래픽은 PC OS 출처이고 공유기 SNMP 지원/설정은 확인하지 않았습니다. CPU/메모리 MIB 수집은 없습니다.

**새 기기 연결을 확정하나요?** 새로운 관측 후보입니다. DHCP·비공개 MAC 때문에 같은 기기가 다른 후보로 보일 수 있습니다.

**실패 미관측은 무엇인가요?** 실행한 검사에서 실패를 보지 못했다는 뜻입니다. 모든 네트워크가 정상이라는 보증이 아닙니다. 비활성 검사나 근거 부족은 SKIPPED/UNKNOWN으로 남깁니다.

**실시간 연결인데 값이 오래된 이유는요?** 소켓 연결 상태와 측정 표본의 최신성은 다릅니다. 수집기가 멈추면 30초 기준으로 갱신 중단을 표시합니다.

**알림 확인 처리는 어디에 있나요?** acknowledgement는 아직 없습니다. Connected의 사용자 확인 기기는 별도 개념입니다. 장애의 발생/복구 이력과 필터를 보여줄 수 있습니다.

**프론트엔드에서 무엇을 설계했나요?** 출처별 상태/빈값 표현, 단일 소켓과 REST 재동기화, 타입/응답 검증, 차트 데이터 제한, 관측 탭·반응형·Topology 상호작용을 코드로 설명할 수 있습니다. 개인 작성 역할은 본인이 확인한 부분만 진술합니다.

## 시연 실패 시 대응

- API 연결 실패: 8080 프로세스/DB와 프록시 대상을 확인한다. 화면의 마지막 데이터를 실시간 값으로 설명하지 않는다.
- 트래픽 없음: 로컬 PC 등록, LOCAL_INTERFACE/LOCAL_HOST, 실제 활성 어댑터와 첫 기준점 대기를 확인한다. 가짜 값을 채우지 않는다.
- DHCP 변경: 현재 인터페이스·게이트웨이를 재조회하고 자동/능동 관측 범위를 다시 승인한다. 기존 후보를 삭제하지 않는다.
- 진단 외부 실패: 단일 대상·방화벽·DNS 캐시 등의 한계로 설명하고 저장 결과를 사용한다. 인터넷/ISP 고장을 단정하지 않는다.
- 장비 장애가 없음: 실제 화면의 빈 Alert와 격리 H2 캡처를 보여준다. 실장비 장애를 만들지 않는다.
- 인터넷·SNMP 장비가 없음: 마스킹된 실측 캡처와 테스트 보고서를 사용하고 재현하지 못한 부분을 NOT_TESTED로 밝힌다.
- 절대 하지 않을 작업: DB 초기화, 운영 샘플 주입, 무승인 능동 탐색, 라우터 설정 변경, 무승인 push/merge.
