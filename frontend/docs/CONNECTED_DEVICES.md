# Connected Devices 개발 및 검증 기록

누적 횟수·2분 자동 수동형 관측·이력 탭·삭제 보호의 최신 동작은 [연결 장비 누적 관측 이력](DEVICE_OBSERVATION_HISTORY.md)을 참고한다. 아래 내용은 최초 Connected Devices 개발 시점의 기록이다.

브랜치: `feat/connected-devices` · 검증일: 2026-11-10 (한국 시간)

## 기능과 사용 방법

사이드바의 **Connected Devices** (`/connected-devices`)에서 로컬 네트워크의 발견 후보와 사용자 지정 정보, 관측 이력을 관리한다. 기존 Network Discovery는 탐색 실행과 원본 이력·관제 등록을 담당하고, Connected Devices는 탐색 회차를 넘어 후보 정보를 보존한다. 공유기 관리자 API·계정·SNMP에 의존하지 않는다.

1. **이웃 캐시 새로고침**은 기존 Windows `Get-NetNeighbor` 수동 탐색을 실행한다. 현재 개인 LAN과 인터페이스를 동적으로 확인하며 Ping을 보내지 않는다. 화면 진입만으로 탐색하지 않는다.
2. **탐색 이력 가져오기**는 이미 저장된 Discovery 세션을 회차당 30개 가져온다. 필요하면 **더 이전 이력 가져오기**로 이어서 가져온다. 네트워크 검사를 시작하지 않는다.
3. 장비 이름을 누르면 상세 패널에서 IP·MAC·최초/마지막 발견·마지막 응답·원본 이력·기존 관제 연결을 확인한다. 이름, 장비 유형, 연결 방식, 메모와 사용자 확인 여부를 저장할 수 있다.
4. **승인 후 능동 탐색**에서 표시된 현재 개인 서브넷에 동의한 뒤 **승인한 범위 탐색**을 누르면 기존 제한적 ICMP 탐색을 실행한다. 진행률·취소를 지원한다. 범위가 바뀌면 기존 동의를 해제한다.
5. 관제하지 않는 후보는 별도 체크박스로 Ping 주기 검사에 동의한 후 **Ping 관제 대상으로 등록**한다. 기존 `DeviceService`를 사용하고 같은 IP가 이미 등록되어 있으면 기존 대상을 반환한다. 보관 장비를 자동 복원하지 않는다. 실행 PC는 기존 로컬 네트워크 등록 기능을 사용한다.

이름·종류·연결 방식은 후보 관리 정보다. 같은 IP의 관제 Device 이름을 자동으로 덮어쓰지 않는다. 유형과 유선/무선 지정에는 **사용자 지정** 출처를 표시한다. 현재 수집 소스에는 확인된 hostname·제조사 정보가 없으므로 **알 수 없음**으로 표시하며 외부 DNS/OUI 서비스로 IP나 MAC을 보내지 않는다.

검색은 이름·IP·MAC·메모를 지원한다. 관측 상태, 사용자 확인 여부와 현재 네트워크로 필터링할 수 있다. 이전 네트워크 후보는 자동 삭제하지 않으며 현재 상태를 확인 불가로 표시한다.

## 공유하는 수집 및 등록 로직

```text
Network Discovery / Connected Devices 실행 버튼
  → 기존 /api/discovery/scope, /passive, /active, /sessions/{id}/cancel
  → 기존 DiscoveryService / WindowsDiscoveryReader / PingCollector
  → DiscoveryStore: 원본 discovered_devices 저장
  → ConnectedInventory: 같은 트랜잭션에서 원본 관측 ID를 재사용
  → PostgreSQL 저장 커밋 → 기존 STOMP 연결 /topic/connected-devices
  → 공유 Provider → Connected Devices 목록/상세와 Dashboard 요약
```

- 탐색 엔진, PowerShell 명령, 능동 Ping 스케줄러를 새로 만들지 않았다. 기존 범위 fingerprint·RFC1918 제한·직접 연결 경로·네트워크 변경 검사·최대 /24·동시 최대 4개·초당 최대 4회·요청/전체 타임아웃·쿨다운·중복 탐색 차단·취소를 그대로 사용한다.
- `DiscoveredDevice.response()`로 기존 Discovery 응답 매핑을 공유한다. `DiscoveryStore.append()`는 원본 저장과 후보/관측 이력 저장을 같은 트랜잭션으로 처리한다.
- 기존 Ping 최신 표본과 마지막 응답 시각을 읽는다. 목록이나 상세 조회가 추가 Ping을 보내지 않는다. 응답 근거는 `DISCOVERY` 또는 `PING_MONITORING`으로 구분한다.
- 기존 `DeviceService.create()`와 IP 유일 제약으로 관제 등록을 처리한다. 등록 승인 없이 자동으로 Device를 만들지 않는다. Topology에는 등록된 Device만 기존 규칙으로 반영하며 물리 링크는 생성하지 않는다.
- 후보 알림은 기존 장애 알림과 별도의 이벤트 테이블과 화면을 사용한다. 새로운 관측을 Ping 장애·복구 이벤트로 바꾸지 않는다.

## 저장 모델과 식별 원칙

기존 Hibernate `ddl-auto=update` 구조를 유지해 다음 테이블만 추가했다. DB 초기화나 기존 행 삭제는 하지 않았다. 실제 검증 서버의 재시작은 `ddl-auto=validate`로 확인했다.

| 테이블 | 용도와 보호 |
| --- | --- |
| `connected_candidates` | IP·알려진 MAC·네트워크 범위·최초/최근 시각·사용자 이름/유형/메모/연결 방식·확인 여부. 후보 identity hash 유일 제약, 네트워크/시각 및 IP/MAC 인덱스 |
| `connected_observations` | 원본 Discovery 관측 ID 유일 제약, 세션 ID·당시 IP/MAC·발견 방법·응답·오류·시각. 후보/시각 및 세션/IP 인덱스 |
| `connected_candidate_events` | 원격 후보당 새 후보 발견 이벤트 1개. candidate FK 유일 제약 |
| `connected_catalog` | 저장 버전과 전역 DB 잠금. 실시간 저장·이력 가져오기·사용자 수정을 직렬화해 중복 후보/알림 방지 |

네트워크 이력 범위는 인터페이스 이름·사설 CIDR·게이트웨이로 구분한다. 실행 PC의 DHCP 주소만 바뀌면 같은 LAN 이력을 유지한다. 탐색 실행 승인은 기존의 더 엄격한 fingerprint를 그대로 사용한다.

원격 후보는 **네트워크 범위 + IP + MAC(없으면 미확인)** 조합의 반복 관측만 재사용한다. 같은 MAC의 다른 IP 또는 같은 IP의 다른 MAC을 같은 기기로 자동 병합하지 않는다. 상세에는 겹치는 식별 정보의 다른 후보 ID를 최대 20개 보여준다. DHCP·스마트폰 비공개 MAC으로 동일 기기가 다른 후보로 보일 수 있으며, 사용자 확인 정보도 새 후보로 자동 복사하지 않는다.

MAC이 없는 Ping은 같은 IP의 후보가 하나일 때 해당 **주소의 응답 이력**으로만 기록한다. 저장된 MAC·사용자 신원 정보를 바꾸지 않는다. 같은 IP의 후보가 여러 개라면 임의의 MAC 소유자를 선택하지 않는다. 같은 IP의 Device 링크 역시 기기 동일성 인증이 아니다. 실행 PC의 로컬 역할은 별도 식별자로 유지하여 PC DHCP 변경 시 중복 생성하지 않는다.

경로에 적힌 게이트웨이 주소만으로는 후보를 생성하지 않는다. Neighbor 관측 또는 실제 ICMP 응답이 있어야 원격 후보가 생긴다. 처음부터 미응답/수집 오류인 주소를 장비 목록에 추가하지 않는다. 이미 알려진 후보의 미응답·오류는 이력에 남기며 마지막 발견 시각을 성공으로 갱신하지 않는다.

## 상태 판단 기준

| 상태 | 기준 |
| --- | --- |
| `LOCAL` | 현재 LAN 실행 PC의 15분 이내 로컬 인터페이스 관측 |
| `RESPONDING` | 15분 이내 발견된 후보이며 최신 유효한 IP 검사 응답이 2분 이내. 기존 Ping 표본도 출처를 표시해 재사용 |
| `OBSERVED` | 15분 이내 Neighbor 등으로 발견했지만 최근 응답을 확정하지 못함. Ping 미응답도 연결 해제로 바꾸지 않음 |
| `STALE` | 마지막 발견/응답이 15분보다 오래됨. 관측의 나이가 오래됐다는 의미 |
| `UNKNOWN` | 현재 LAN 확인 불가·다른 네트워크·최신 Ping 수집 오류 또는 이후 탐색 실패로 현재 판단이 불가능함 |

Neighbor `STALE`·`UNREACHABLE` 같은 캐시 상태는 원본 근거로 보존하지만 Wi-Fi 연결 해제로 해석하지 않는다. `RESPONDING`도 IP 응답 확인일 뿐 Wi-Fi/유선 연결 방식을 뜻하지 않는다. 연결 해제 알림은 구현하지 않았다.

상단 새 후보 수는 현재 LAN에서 24시간 이내 처음 발견했고 사용자가 확인하지 않은 원격 후보 수다. 실행 PC는 포함하지 않는다. 같은 후보의 반복 관측과 이력 재가져오기로 새 이벤트가 중복 생성되지 않는다.

## API·Dashboard·WebSocket

| API | 동작 |
| --- | --- |
| `GET /api/connected-devices` | 현재 범위·요약·최근 후보 1,000개·새 후보 이벤트 50개·전체 저장 수·조회 버전 |
| `GET /api/connected-devices/{id}` | 후보 상세·최근 관측 100건·관련 가능 후보 ID |
| `PUT /api/connected-devices/{id}` | 사용자 정보 수정. 버전 충돌은 409, 이름 100자·메모 1,000자 제한 |
| `POST /api/connected-devices/{id}/register` | 후보 버전·현재 개인 LAN·명시적 승인 확인 후 기존 Ping Device 등록 |
| `POST /api/connected-devices/sync?before=...` | 저장된 Discovery 이력 30개씩 가져오기. 네트워크 요청 없음 |

Dashboard에는 관제 Device 수와 별개인 **발견 장비** 요약을 추가했다. 사용자 미커밋 변경이 있던 `DashboardPage.tsx`를 수정하지 않고 `AppLayout`에 요약을 연결했다.

기존 WebSocket 하나에서 `/topic/connected-devices`를 추가 구독한다. 저장·이름 수정·등록·탐색 종료·기존 Ping 갱신을 알려준다. 무효화 프레임에는 IP/MAC을 복제하지 않고 변경 이유·후보 ID·버전·시각만 전달한다. 실제 후보 정보는 로컬 동일 출처 API로 조회한다. 알림을 300ms 단위로 묶고, 15초 보조 조회 및 재연결 동기화를 수행한다. 저장 버전과 생성 시각을 비교하여 역순 응답을 배제한다. 표시할 수 없는 메시지는 기존 소켓 검증 흐름에서 제외한다.

## 실제 환경 결과

2026-11-10 14:55:34에 실제 Windows와 PostgreSQL에서 확인한 수동 탐색 결과:

| 항목 | 결과 |
| --- | --- |
| 현재 사설 범위 | 동적 조회 결과 `192.168.219.0/24` |
| 실행 PC | `192.168.219.102`, `LOCAL`, 기존 관제 ID 6 |
| Neighbor 후보 | `192.168.219.1`, 실제 MAC 확인. 기존 Ping 표본을 재사용해 당시 `RESPONDING`, 기존 관제 ID 5 |
| Discovery 원본 | 수동 세션 #2, `COMPLETED`, 로컬·기본 경로·Neighbor 관측 3건 |
| Connected Devices | 경로 주소만의 행을 제외한 후보 2개, 새 원격 후보 이벤트 1개 |
| 반복 조회·재시작 | 후보 ID 1·2 유지, 이벤트 1개 유지. 관측 이력은 추가 보존 |

이 결과는 **당시 로컬에서 관측한 후보 2개**다. 집 안의 모든 단말이 두 대라는 뜻이 아니다. LG U+ GAPD-7300 관리 페이지·관리자 계정·SNMP는 사용하지 않았다. 능동 탐색·실제 장비 정보 수정·관제 신규 등록·기기 연결 해제는 실제 환경에서 수행하지 않았다.

기존 관제 장비 2개의 ID·이름·IP·수집 모드·로컬 바인딩·SNMP 플래그를 보존했다. 과거 트래픽 수집 오류 이력(ID 13)도 남아 있었다. Mock 장비/메타데이터는 실제 PostgreSQL에 저장하지 않았다. IP/MAC을 포함한 실제 검증 원본과 화면 캡처는 로컬 임시 디렉터리에만 보관하고 Git에 추가하지 않았다.

## 테스트 및 커밋

| 검증 | 결과 |
| --- | --- |
| Backend staged 스냅샷 | JUnit **143개**, 실패/오류 0개, `bootJar` 성공 |
| 신규 Backend 통합 | 16개: Discovery/Neighbor 재사용, 반복/동시 저장, DHCP·비공개 MAC, 새 후보 중복 알림 방지, 미응답·오류·노후 상태, 사용자 수정/충돌, 중복 없는 관제 등록, 범위 변경 차단, HTTP 입력, 트랜잭션 롤백, 실제 STOMP 수신 등 |
| 기존 Backend 회귀 | Ping·Discovery 승인/범위/취소/속도 제한·진단·트래픽·SNMP 테스트 포함. H2 또는 loopback 테스트 환경 사용 |
| Frontend staged 스냅샷 | 단위 **56개**, TypeScript/Vite 빌드, ESLint 통과 |
| 신규 Frontend 단위 | 7개: 미확인 정보·검색/필터·DHCP/MAC 후보 유지·역순 응답·손상 입력·상세 이력·WS 검증 |
| Chrome Mock | **4개 흐름**: 목록/상세/수정/관제 등록, 공유 탐색 승인/취소/범위 변경, WS/Dashboard/Topology, 390px/오류/재전송 방지 |
| Chrome 실환경 | **3개 흐름**: 실제 Neighbor/소켓/중복 알림, 상세/이력/Dashboard, 390px/단일 소켓 |
| PostgreSQL | 새 테이블 추가·실측 저장·기존 정보 보존·스키마 validate 재시작 후 지속성 확인 |

두 기능 커밋은 사용자 Dashboard 변경을 제외한 **실제 staged 트리**를 임시 디렉터리로 추출해 검증했다. Chrome 최종 실행도 staged 프론트엔드를 제공하는 서버에서 수행했다. JavaScript 예외는 0건이다. 초기 브라우저 도우미의 소스 모듈 가로채기와 textarea 입력 지원 문제를 수정한 뒤 최종 흐름을 모두 재실행했다. 미해결 테스트 실패는 없다.

| 해시 | 메시지 | 포함 변경과 검증 |
| --- | --- | --- |
| `50fc0d1` | `feat: Discovery 관측을 재사용하는 발견 장비 이력과 후보 알림 추가` | Backend 19개 파일. staged JUnit 143개·bootJar, 실제 수동 조회/저장/재시작 |
| `2fb5a85` | `feat: Connected Devices 목록과 사용자 정보 및 실시간 현황 화면 추가` | Frontend 17개 파일. staged 단위 56개·빌드·린트·Chrome Mock 4개/실환경 3개 |

문서 커밋은 Git 이력에서 확인한다. 내용 검토와 `git diff --check`로 검증한다. push·merge는 수행하지 않았다. 작업 시작 시 존재했던 `DashboardPage.tsx`의 이벤트 병합 함수 분리 변경은 수정·stage·커밋·되돌리기 없이 보존했다.

재검증 명령:

```powershell
cd D:\NetWatch\backend
.\gradlew.bat --no-daemon --max-workers=1 '-Dorg.gradle.jvmargs=-Xmx256m' test bootJar
cd D:\NetWatch\frontend
npm.cmd test
npm.cmd run build
npm.cmd run lint
# 로컬 frontend/API가 실행된 상태에서 Mock 검증
npm.cmd run test:browser -- --connected
# 실제 환경 GET 및 수동 Neighbor 조회 검증. 능동 탐색·수정·등록 없음
npm.cmd run test:browser -- --connected-live
```

## 변경 파일

Backend 19개:

- `backend/src/main/java/com/netwatch/backend/connected/ConnectedCandidate.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedCandidateEvent.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedCandidateRepository.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedCatalog.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedCatalogRepository.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedController.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedEventRepository.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedIdentity.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedInventory.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedModels.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedObservation.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedObservationRepository.java`
- `backend/src/main/java/com/netwatch/backend/connected/ConnectedStatus.java`
- `backend/src/main/java/com/netwatch/backend/discovery/DiscoveredDevice.java`
- `backend/src/main/java/com/netwatch/backend/discovery/DiscoveryRepository.java`
- `backend/src/main/java/com/netwatch/backend/discovery/DiscoveryResponse.java`
- `backend/src/main/java/com/netwatch/backend/discovery/DiscoveryStore.java`
- `backend/src/main/java/com/netwatch/backend/websocket/DeviceMetricPublisher.java`
- `backend/src/test/java/com/netwatch/backend/connected/ConnectedIntegrationTest.java`

Frontend 17개:

- `frontend/scripts/browser-smoke.mjs`
- `frontend/scripts/connected-browser-checks.mjs`
- `frontend/src/App.tsx`
- `frontend/src/api/connectedApi.ts`
- `frontend/src/components/connected/ConnectedDetail.tsx`
- `frontend/src/components/connected/ConnectedSummary.tsx`
- `frontend/src/components/connected/DiscoveryActions.tsx`
- `frontend/src/components/connected/connected.css`
- `frontend/src/components/layout/AppLayout.tsx`
- `frontend/src/context/ConnectedContext.ts`
- `frontend/src/context/ConnectedProvider.tsx`
- `frontend/src/context/MonitoringProvider.tsx`
- `frontend/src/hooks/useMonitoringSocket.ts`
- `frontend/src/pages/ConnectedDevicesPage.tsx`
- `frontend/src/types/connected.ts`
- `frontend/src/utils/connected.ts`
- `frontend/tests/connected.test.mjs`

문서 2개: `frontend/README.md`, `frontend/docs/CONNECTED_DEVICES.md`.

## 제한과 추가 확인 범위

- Neighbor 캐시는 전체 접속 단말 목록이 아니다. 응답을 거부하는 장비·다른 단말끼리만 통신하는 기기는 누락될 수 있다. 유선/무선·실제 접속/연결 해제·제조사·기기 동일성은 자동 확정하지 않는다.
- 원격 DHCP 변경이나 MAC 랜덤화로 새 후보가 생길 수 있다. 사용자 판단 없이 서로 다른 IP/MAC의 이름·메모·확인 여부를 합치지 않는다. 네트워크 이력 키는 인증된 네트워크 신원이 아니므로 같은 인터페이스/서브넷/게이트웨이를 쓰는 다른 장소까지 완전히 구별하지는 못한다.
- 목록은 전체 네트워크 이력 중 최근 1,000개, 상세 관측 100개, 관련 가능 후보 20개, 새 후보 이벤트 50개로 제한한다. 상단 요약은 반환된 현재 LAN 후보 기준이며 전체가 잘리면 안내한다. 전체 관측 DB의 장기 보관·정리 정책과 대규모 페이지 조회는 후속 범위다.
- IPv4와 기존 Windows Discovery 범위만 지원한다. 원격 명령 API·포트 스캔·SNMP 탐색·공유기 관리자 자동화·수동 장비 병합은 구현하지 않았다.
- DHCP 재할당·MAC 랜덤화·케이블 분리·능동 탐색 취소/네트워크 전환은 격리된 테스트로 검증했다. 실제 기기 연결을 강제로 끊거나 공유기 설정을 바꾸지 않았다.

일상 사용은 최신 소스로 기존 backend/frontend를 실행한다. 이번에 시작한 18081 API와 5186 Vite 검증 서버는 소유 프로세스 확인 후 종료했다. 기존 사용자 서버는 종료하거나 변경하지 않았다.
