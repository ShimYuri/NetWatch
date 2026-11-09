# 실제 네트워크 관제 안정화와 Dark UI · 2026-11-09

## 범위와 기준 상태

기존 프로젝트를 유지하고 실제 Ping 관제의 정확성을 우선 개선했다. GNS3·교육/실습·장애 시뮬레이션 플랫폼 확장·외부 배포는 제외했다. 기존 시연 장비 기능은 삭제하지 않고 실제 관측과 계속 구분한다.

작업 브랜치는 `feat/device-pages`, 시작 HEAD는 `e3d809b`다. 기존 Dashboard의 공통 이벤트 병합 함수 추출 한 건을 보호했으며 이번 커밋들에 포함하지 않았다. 부분 커밋은 index로 구성한 별도 검증본에서 테스트했다. push·merge는 수행하지 않았다.

| 점검 대상 | 시작 상태 | 이번 결과 |
| --- | --- | --- |
| Dashboard/Devices/Detail/Alerts | 구현 완료 | 기존 기능 유지, 다크 UI·실제 관측 우선 표시 |
| CRUD·IPv4·중복 방지·이력 보존 | 구현 완료 | 회귀 검증 통과 |
| React Flow 토폴로지 | 구현 완료 | 상태·신선도·모바일 선택 추가, 수동 관계 유지 |
| Windows Ping | 부분 구현 | 실행 오류와 무응답 분리, 출력·자원 정리 보완 |
| 기간별 품질 통계 | 미구현 | 실제 표본 수 기반 신규 API·화면 |
| WS 재연결·중복 이벤트 방지 | 구현 완료 | 유지, 상태/마지막 응답 동기화·시각 중복 보완 |
| 장비별 신선도 | 미구현 | 30초 미갱신·미측정·수집 오류 구분 |
| 장애·복구 이력 | 부분 구현 | 수집 오류 별도 이벤트, 무응답의 의미 명확화 |
| PostgreSQL 호환 스크립트 | 오류 발견 | 동시 수집 시 잠금 교착 수정, 실제 기동·재시작 검증 |
| SNMP/에이전트·실제 링크 수집 | 미구현 | 추가하지 않음. Ping으로 불가능한 측정으로 안내 |

초기 검증은 프론트엔드 13개·백엔드 19개 테스트 및 빌드·린트가 통과했다.

## 구조와 주요 파일

```text
frontend/src/
  api/                 # 기존 CRUD·이력 API, 신규 qualityApi
  context/             # 공용 MonitoringProvider: 단일 상태·신선도 시계
  hooks/               # STOMP 연결·구독·정리
  pages/               # 기존 4개 화면
  components/
    dashboard/         # 상태 요약·실제 장비 확인 목록
    devices/           # 목록·등록·수정·삭제
    monitoring/        # 차트·DataFreshness·NetworkQualityPanel
    topology/          # 기존 React Flow·선택 장비 진단
  utils/               # 메시지 검증·측정 세션·정렬·배치 저장
  index.css            # 공통 다크 색상 토큰
backend/src/main/java/com/netwatch/backend/
  device/              # 장비·관측 세션·CRUD
  monitoring/          # Ping·상태 평가·스케줄러
  metric/              # 표본 저장·이력·기간별 품질 집계
  event/               # Alert 중복 방지·복구·이력
  websocket/           # 커밋 후 DTO 발행
  config/              # 초기 데이터·공통 예외
```

### Phase 1 — 수집과 데이터 정확성

- `PingCollector`, `PingResult`: 검증된 IPv4만 쉘 없이 전달한다. Ping 자체 응답 대기는 1초, 프로세스 대기는 2.5초다. 실행/파싱/중단/프로세스 시간 초과는 `collectionError`로 구분한다. 종료 시 실행 중 자식 프로세스를 정리한다.
- TTL이 있는 응답 행의 ASCII `TTL`, 숫자, `ms`만 분석해 OEM/ANSI/UTF-8의 한글 인코딩에 의존하지 않는다. TTL 없는 통계의 0ms를 성공으로 오인하지 않는다. `<1ms`는 정수 저장값 0이며 UI는 `1 ms 미만`, 차트는 근사 해상도를 설명한다.
- `DeviceStatusEvaluator`, `PerformanceAlertEvaluator`: `COLLECTION_ERROR`를 ICMP 실패와 분리한다. 연속 실패/복구 기본값 3/2는 기존 설정으로 변경 가능하다. 지속 장애와 수집 오류 Alert는 같은 이벤트를 유지하며 복구 시각·지속 시간을 저장한다.
- 실제 Ping 표본은 매 시도 저장한다. 수집 오류의 지연·손실은 null이며 ICMP 손실 창에 포함하지 않는다. 기존 시연 모드의 저장 간격은 유지한다.
- `NetworkQualityService/Controller`, Repository 집계: `/api/devices/{id}/quality?minutes=15`로 성공/실패/오류 수, 평균·최소·최대 지연, 표본 성공률·손실률을 조회한다. 실제 ICMP 유효 표본이 없으면 비율·지연은 null이다. 시간 가동률을 계산했다고 주장하지 않는다.
- `probeRecorded`가 없는 과거 간격 저장 행은 전체 시도 통계에서 제외한다. `monitoringStartedAt` 이후 현재 대상의 표본만 조회하며 IP/수집 모드 변경 전 데이터는 현재 그래프·통계에 섞지 않는다. 기존 행은 삭제하지 않는다.
- `MonitoringProvider`, `measurement.ts`: 상태 토픽과 메트릭의 시간 순서를 비교해 늦은 응답의 상태 롤백을 막는다. 동일 상태에서도 마지막 응답을 갱신한다. REST 요청 도중 받은 상태·표본도 반영한다. 같은 시각의 소수초 표기 차이는 중복으로 병합한다.
- 소켓 마지막 유효 메시지 수신, REST 동기화, 장비 측정 시각을 구분한다. 소켓이 연결되어도 표본이 30초 이상 오래되면 갱신 중단이다. PC/서버 시계가 다르면 신선도 판단에 영향을 주므로 같은 로컬 시간 환경을 전제로 한다.

### Phase 2 — 다크 관제 화면

- 모든 컴포넌트 CSS·차트·토폴로지 색상을 `index.css` 토큰으로 통일했다. 배경 `#11191B`, 표면 `#222D30`, 세이지 `#9BC9AE`, 경고 `#E6BB72`, 심각 `#E69A8A`, 기본 글자 `#F2F5F3`를 사용한다.
- 상태는 아이콘·텍스트·색상으로 표현한다. 버튼/입력/테이블/모달의 hover·focus·active·disabled 및 차트 툴팁도 다크 테마를 따른다. 대표 텍스트/상태 조합 6개의 대비는 4.5:1 이상이다. 전체 WCAG 인증을 의미하지 않는다.
- Dashboard는 전체 상태 → 실제 장비 확인 목록 → 토폴로지·진단 → 품질 차트 → 장비/이벤트 순서다. 시연 장비를 실제 이상 장비 수에 섞지 않는다. 연속 실패 판정 전의 일시적 무응답도 확인 목록에 표시한다.
- 장비 목록은 실제 종류·마지막 응답·신선도·Ping을 표시하고 이름·IP·상태·최근 응답 순으로 정렬한다. 상세 화면은 실제 Ping 품질을 중심으로 구성하며 가상 CPU/메모리/트래픽은 기존 시연 장비에만 표시한다.
- 노드 선택·드래그·확대·맞춤·수동 연결/브라우저 저장을 유지했다. 작은 화면에는 장비 선택 메뉴를 추가했다. 점선은 사용자가 구성한 관계이며 케이블·포트·링크 상태를 자동 추정하지 않는다.

## Phase 3 검증 결과

| 검증 | 결과와 실제 범위 |
| --- | --- |
| 최종 프론트엔드 | 테스트 20개·TypeScript/Vite 빌드·ESLint 통과 |
| 최종 백엔드 | H2 자동화 31개 통과, 실패/오류 0 |
| Chrome 기본 회귀 | 14개 흐름 통과, JavaScript 예외 0 |
| Chrome 복원 검증 | 소켓 연결 중 표본 노후화 표시, 실제 검증 서버 종료/재시작·PostgreSQL 장비 4개 유지·단일 소켓·REST 재동기화 통과 |
| 실제 Ping | Windows loopback `127.0.0.1`의 실제 수집·저장·통계·화면 검증 |
| Mock 검증 | 시간 초과·실행 실패·인코딩·프로세스 종료, 연속 실패·중복 Alert 방지·복구 2회 조건, 수집 오류 제외·품질 집계 |
| 실제 PostgreSQL | 장비/최근 메트릭/이벤트/Alert/장비별 이력/품질 API 7개 경로 200, 추가 컬럼 3개 적용, 기동·재시작 확인 |
| 반응형 | 1440px 데스크톱·390px 모바일, 전체 화면 가로 넘침 없음, 모바일 장비 선택 확인 |

일반 Chrome 회귀는 **빈 H2 demo**에만 CRUD 데이터를 쓴다. 별도 `--resilience` 검증은 설정된 프록시 서버에 GET만 보내며, 45초 시계 주입으로 표본 노후화를 재현한다. 실제 네트워크를 끊거나 공유기를 재부팅하지 않았다.

PostgreSQL 검증 전 행은 장비 4개·메트릭 33,484개·이벤트 7개였다. 기존 8080 서버가 별도로 수집 중이어서 메트릭 수는 검증 중 증가했다. 검증용 18081 서버는 수집·seed를 끄고 실행했으며 장비 4개와 이벤트 7개를 유지했다. 인증 정보·운영 설정 파일·실제 장비 화면은 신규 커밋에 포함하지 않았다.

### 발견한 문제와 해결

1. 초기 Ping 코드가 실행 오류까지 네트워크 손실로 세었다. 별도 수집 오류 상태·이벤트·null 측정값으로 분리했다.
2. 간격 저장 이력으로 모든 Ping 시도의 성공률을 계산할 수 없었다. 신규 실제 표본을 전부 기록하고 과거 표본과 구분했다.
3. 상태가 유지되는 장비의 마지막 응답과 오래된 데이터가 충분히 드러나지 않았다. 공용 상태 업데이트와 독립적인 신선도 표시로 개선했다.
4. PostgreSQL에서 기존 수집 서버와 병행 기동할 때 호환 스크립트가 이벤트 테이블부터 잠가 교착이 발생했다. 수집 코드와 같은 장비 → 이벤트 순서로 수정하고 5초 대기 제한을 적용했다. 실제 staged 백엔드의 재시작으로 재검증했다.
5. 연속 실패 임계치에 도달하기 전 최신 표본이 무응답이어도 전체 정상 문구가 표시될 수 있었다. 확정 상태와 최근 관측을 구분해 확인 목록에 표시했다.
6. 열린 무응답 이벤트 중간에 수집 오류가 끼면 다음 한 번의 응답에서 조기 복구될 수 있었다. DB의 열린 이벤트를 확인해 복구 2회 조건을 유지하고 해당 회귀 테스트를 추가했다.

## 커밋과 단계별 검증

| 해시 | 영어 메시지 | 해당 변경의 검증 |
| --- | --- | --- |
| `96a6881` | `fix: distinguish ping collection errors from missing responses` | backend 27, frontend 14, build/lint |
| `e01a89f` | `feat: report measured ping quality and data freshness` | backend 30, frontend 18, build/lint, Chrome 14 |
| `5350d0f` | `feat: add a dark operations workspace` | frontend 19, build/lint, Chrome 14, 토큰·대비 검사 |
| `d6784c8` | `fix: align migration locks with device collection` | 실제 PostgreSQL staged 기동·재시작, GET 조회, Chrome 복원 2개 흐름, 스크립트 구문 검사 |
| `181f2be` | `fix: surface transient ping failures in network attention` | frontend 20, build/lint, 최종 Chrome 14; backend 전체 30 재검증 |
| `f220c04` | `fix: retain outage recovery checks after collection errors` | 실제 staged backend 31개 통과, 수집 오류 사이의 복구 조건 검증 |

이 문서·README·이전 기록 안내·검증 이미지는 `docs: document real monitoring and dark UI validation` 커밋으로 정리한다. 문서 자체의 해시는 Git 이력으로 확인한다.

## 로컬 실행과 실환경 확인

일반 실행은 기존 README의 PostgreSQL → `backend/.\gradlew.bat bootRun` → `frontend/npm.cmd run dev` 순서다. 기존 8080 서버가 구버전이면 사용 중인 작업을 마친 뒤 사용자가 그 서버를 종료하고 새 코드로 실행해야 한다. 에이전트는 사용자 서버를 종료하지 않았다.

1. 기존 실행 중인 NetWatch의 작업을 확인하고 새 백엔드 한 개만 8080에서 실행한다. DB 초기화나 기존 행 삭제는 하지 않는다.
2. 장비 관리에서 `127.0.0.1`, 수집 모드 `실제 Ping`으로 등록한다. 이미 등록되어 있으면 기존 항목을 사용한다.
3. 수집 시각·마지막 응답·토폴로지·목록·상세가 함께 바뀌고, 상세 품질의 표본 수가 증가하는지 확인한다. Windows의 `<1ms`는 화면에서 `1 ms 미만`이다.
4. 본인이 관리하는 실제 공유기/PC의 IP를 확인한 뒤 등록한다. 별도 PowerShell에서 `ping -4 -n 5 -w 1000 <장비 IP>` 결과와 비교한다. ICMP 차단 장비는 서비스가 정상이어도 무응답일 수 있다.
5. 이미 ICMP에 응답하지 않는 허가된 테스트 대상이 있다면 연속 3회 후 무응답 이벤트가 한 건만 유지되는지 확인한다. 실제 네트워크를 강제로 끊지 않는다. 자연 복구나 허가된 테스트 환경에서 2회 연속 응답 후 복구 시각·지속 시간을 확인한다. 이 LAN 장애/복구 시나리오는 이번 작업에서 직접 검증하지 않았다.
6. 검증용 백엔드를 종료하면 재연결 안내와 마지막 관측값이 표시되는지, 다시 실행하면 REST 동기화 후 소켓이 하나만 유지되는지 확인한다. 기존 사용자 서버는 동의 없이 중단하지 않는다.

재현 명령은 README의 H2 브라우저 검증을 사용한다. `--resilience`를 쓰려면 다른 사용자가 쓰지 않는 검증용 백엔드를 별도 포트로 직접 실행하고 수집/seed를 끈다. 그 포트를 프록시 대상으로 지정한 Vite에서 다음을 실행한다.

```powershell
$env:NETWATCH_FRONTEND_URL = 'http://127.0.0.1:5186'
node scripts/browser-smoke.mjs --resilience
```

`RESILIENCE_READY_FOR_RESTART` 이후 본인이 실행한 **검증 서버만** 종료·재시작한다. 테스트는 DB에 쓰기 요청을 보내지 않는다. 새 임시 demo DB를 쓰면 재시작 후 데이터가 사라지므로, 이 검증은 보존되는 PostgreSQL 데이터가 있는 별도 검증 서버를 전제로 한다.

## 남은 범위

- 새 Ping 수집기로 실제 공유기/LAN의 지속 장애·복구와 장시간 안정성을 직접 확인해야 한다. 이번 실제 수집 검증 대상은 loopback이다.
- 실제 CPU·메모리·인터페이스 트래픽, 링크 탐색/상태는 SNMPv3 또는 별도 에이전트 범위를 정해야 한다.
- 다수 장비는 순차 수집 시간이 길어질 수 있다. 30초 신선도 기준과 수집 규모를 함께 확인해야 하며 병렬화·부하 테스트는 후속이다.
- 매 Ping 저장으로 DB가 증가하므로 보관·다운샘플링 정책과 버전별 마이그레이션이 다음 운영 우선순위다. 기존 데이터를 자동 삭제하는 정책은 추가하지 않았다.
- 기존 개발 도구의 npm audit moderate 10개는 별도 유지보수 항목이며 실행 의존성 audit는 0개였다. 기존 로컬 DB 비밀번호 설정은 변경하거나 커밋하지 않았다.

## 검증 화면

모든 저장 이미지는 H2의 loopback/문서용 주소 테스트 장비이며 실제 개인 네트워크 구성도가 아니다.

[Dashboard](screenshots/dark-dashboard.png) · [모바일](screenshots/dark-mobile.png) · [실제 Ping 상세](screenshots/dark-ping-detail.png) · [장비 목록](screenshots/dark-devices.png) · [Alerts](screenshots/dark-alerts.png) · [등록 폼](screenshots/dark-device-form.png)

Ping 옵션·출력 형식 참고: [Microsoft Windows Ping 문서](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/ping).
