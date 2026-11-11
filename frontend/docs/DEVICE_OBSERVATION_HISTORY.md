# 연결 장비 누적 관측 이력

## 2026-11-11 추가 구현 및 재검증

최신 로컬 `feat/device-observation-history`의 기존 구현을 분석해 중복 모델을 추가하지 않았다. `DiscoveredDevice`는 여전히 세션 원본이고, 장비별 누적 기록은 이미 `ConnectedCandidate`와 `ConnectedObservation`으로 분리돼 있었다. `DiscoveredDeviceRepository`, `DiscoverySession`, `DiscoveryStore`, `DiscoveryService`, `DiscoveryController`, `WindowsDiscoveryReader`, Connected API/Provider/페이지 및 기존 Alert·STOMP 연동을 확인했다.

`DiscoveryStore.append()`가 새 원본 저장과 누적 기록 반영을 같은 트랜잭션으로 처리하고, 기존 `/sync`는 저장된 세션을 30개씩 통합한다. 원본 관측 ID로 중복을 막고 `lastObservedAt`의 실제 과거 시각을 사용한다. 이관 시점을 과거 관측 날짜로 만들지 않는다. 이름과 원격 후보 식별 정책은 유지했다.

이번 변경은 기존에 서버 프로퍼티로만 정하던 주기를 **사용자가 화면에서 설정하고 PostgreSQL에 저장**하도록 보완한 것이다.

- 정책에 nullable `intervalSeconds`를 추가했다. 기존 행은 NULL을 서버 기본값 120초로 해석한다. 기존 스키마 확장 방식인 Hibernate update로 컬럼만 추가하고 데이터/테이블 초기화는 하지 않았다.
- `GET /api/connected-devices/observation-policy`로 설정을 별도 조회할 수 있다. 기존 POST에 선택적인 `intervalSeconds`를 추가했으며 API/서비스에서 30~900초를 검증한다. 기존 요청에서 주기를 생략하면 저장된 값 또는 서버 기본값을 유지한다.
- 화면에서 30초·1분·2분·5분·10분·15분을 선택한다. 저장된 별도 유효 주기도 표시할 수 있다. 개인 LAN 확인 후 저장하며, 실행 중에는 **자동 관측 설정 저장** 버튼을 표시한다. 설정 저장 자체는 네트워크 탐색을 실행하지 않는다.
- 스케줄러는 5초마다 DB의 설정과 경과 시간을 확인하고, 실제 OS 수집은 설정 주기가 지난 경우에만 수행한다. 기준은 마지막 시도와 성공 시각 중 더 최근 시각이다. 실제 간격에는 조회 소요와 최대 약 5초의 확인 지연이 더해질 수 있다. 실패 후에도 같은 간격으로 재시도하고 기록은 보존한다.
- 재시작해도 DB의 주기와 최근 수집 시각을 사용하므로 짧은 간격으로 중복 수집하지 않는다. 기존 승인 세대·네트워크 fingerprint·능동 탐색 승인 규칙을 유지한다.
- 상세의 최초/마지막 시각과 횟수를 **관측**으로 명확히 표기하고 네 번째 탭을 **새 장비 후보**로 정리했다.

### 식별 및 수동 병합 검토

원격 후보는 네트워크와 IP·MAC 관측 조합을 보수적으로 유지한다. MAC이 없으면 같은 IP의 유일 후보에 주소 응답 근거를 붙일 수 있지만, 이것이 기기 동일성을 확정하거나 MAC 후보를 영구 병합하는 것은 아니다. DHCP·비공개 MAC 후보는 별도 보관하고 관련 가능성을 표시한다.

현재 구조에서 후보 FK만 바꾸는 수동 병합은 다음 관측에서 이전 식별 키로 후보를 다시 생성할 수 있고, 압축된 관측 구간을 나중에 원래 기기별로 분리할 근거도 충분하지 않다. 안전한 병합에는 식별 별칭, 원래 후보의 귀속 이력, 충돌 확인과 되돌리기 모델이 필요하다. 따라서 이번에는 **수동 병합·분리 API를 추가하지 않고 기존 후보와 원본 이력을 모두 보존**했다. 병합 기능이 제공된 것으로 보고하지 않는다.

### 실제 환경과 격리 테스트 결과

실제 PostgreSQL에는 후보 **3개**가 누적돼 있었다. 기존 8080 서버를 유지하고 새 코드의 검증 서버는 모든 주기 수집을 끈 상태로 실행했다. 새 코드가 기존 레코드와 NULL 기본 주기 120초를 조회하는지 확인했다. 실제 설정값을 바꾸거나 장비 삭제·초기화·능동 범위 탐색을 실행하지 않았다.

기존 실행 서버의 수동 관측은 2026-11-11 **20:03:44 → 20:05:50 KST**에 성공 시각이 갱신됐고, PC의 횟수는 **20 → 21회**로 증가했다. 모든 기존 후보 ID·최초 관측·사용자 이름은 유지됐다. 이는 실측 관측 누적 확인이며 새 5분 설정을 실제 LAN에서 기다려 검증한 결과는 아니다. 새 주기 저장·재시작·실패 재시도 경계는 격리된 H2 및 Mock으로 검증했다.

| 검증 | 결과 |
| --- | --- |
| staged 백엔드 전체 테스트 | **161개**, 실패/오류 0 · 이전 155개 + 신규 6개 |
| staged bootJar | 통과 |
| staged 프론트엔드 테스트 | **60개** 통과, 주기 경계 검증 추가 |
| staged TypeScript/Vite·ESLint | 통과 |
| Chrome Mock | 기존 6개 흐름에 5분 선택·저장·재표시 추가, 모두 통과 |
| Chrome 실제 읽기 전용 조회 | 실제 누적 기록·자동 관측 구간·알림·390px 화면 통과 |
| JavaScript 예외 | 0건 |

백엔드 신규 6개는 주기 영구 저장/서비스 재구성/기존 요청 호환, 120·300초 경계와 실패 재시도, 스케줄 중복 방지 및 재시작, 실제 과거 원본 날짜 유지, HTTP 범위 검증·조회 API를 검증한다. 기존 테스트에 DHCP, 비공개 MAC, MAC 없음, 재등록, 관제·Discovery·진단 및 WebSocket 회귀가 포함된다. 검증은 사용자 Dashboard 변경이 없는 실제 staged 트리의 별도 작업 디렉터리에서 수행했다. Windows 메모리를 고려한 단일 worker/JVM 제한은 검증용 init script에만 적용했다. 운영 설정이나 시스템 PowerShell 실행 정책은 변경하지 않았다.

변경 파일:

- 백엔드: `connected/ConnectedController.java`, `ObservationPolicy.java`, `ObservationPolicyView.java`, `PassiveObservationService.java`, `connected/ObservationHistoryTest.java`.
- 프론트엔드: `src/api/connectedApi.ts`, `src/components/connected/AutomaticObservation.tsx`, `ConnectedDetail.tsx`, `connected.css`, `src/pages/ConnectedDevicesPage.tsx`, `src/utils/connected.ts`, `tests/connected.test.mjs`, `scripts/connected-browser-checks.mjs`, `browser-smoke.mjs`.
- 문서: 이 파일과 `README.md`.

커밋:

- `5fafe7f` `feat: 자동 관측 주기를 영구 저장하고 재시작 후 수집 간격 유지` — 백엔드와 6개 회귀 테스트, 전체 161개·bootJar 통과.
- `e42fd81` `feat: 연결 장비 자동 관측 주기 설정과 관측 용어 개선` — 주기 설정·관측 용어·Mock 검증, 60개·빌드·ESLint·Chrome 통과.

기존 8080 백엔드는 작업 중 재시작하지 않았다. **새 주기 저장 기능을 사용하려면 해당 백엔드를 새 소스로 재빌드·재시작해야 한다.** 별도 검증 API/Vite는 종료한다. 기존 사용자 `DashboardPage.tsx` 수정과 백엔드 crash/replay 로그 8개는 수정·stage·커밋하지 않았다. push·merge는 하지 않았다.

Neighbor는 전체 접속 명단이 아니며, 캐시만으로 온라인·Wi-Fi 연결·해제·동일 기기를 확정하지 않는다. 백엔드가 꺼진 구간의 관측을 생성하지 않는다. 실제 DHCP·MAC 변경은 강제하지 않았다. 기존 목록 1,000개/상세 100구간 표시 한계와 장기 대량 데이터 성능은 남아 있다. 아래는 2026-11-10 최초 구현 기록이다.

검증일: 2026-11-10 · 작업 브랜치: `feat/device-observation-history`

## 기존 구현에서 확인한 사항

- `connected_candidates`, `connected_observations`, `connected_events`는 이미 PostgreSQL에 저장되고 있었다. 재탐색이 기존 후보를 일괄 삭제하지 않으며 최초/마지막 발견 시각과 사용자 지정 이름도 보존했다.
- `탐색 이력 가져오기`는 기존 Discovery 세션을 30개씩 읽어 원본 관측 ID로 중복 없이 통합하는 기능이었다. 새 네트워크 탐색을 실행하는 버튼이 아니다.
- 기존에는 백엔드만 켜 놓았을 때 반복적으로 Neighbor 캐시를 수집하는 기능과 누적 발견 횟수 표시가 없었다. 수집 엔진과 후보 식별 정책은 재사용하고 이 부분을 확장했다.

## 구현한 동작

자동 관측은 기존 `DiscoveryService`와 `WindowsDiscoveryReader`를 사용해 Windows Neighbor 캐시 및 실행 PC 정보를 읽는다. 기본 간격은 **120초 + 실제 조회 소요 시간**이며 백엔드에서 실행되므로 브라우저가 필요 없다. 새 Discovery 세션을 생성하거나 능동 Ping 범위를 자동 탐색하지 않는다. 기존 관제 Ping 결과도 기존 방식으로 읽는다.

현재 네트워크를 소유·관리하는 개인 LAN으로 확인한 뒤 화면의 체크박스와 **이 개인 LAN에서 자동 관측 켜기**를 사용한다. 설정과 승인 식별자는 DB에 보존한다. 실행 PC의 IP, 인터페이스 또는 네트워크 fingerprint가 달라지면 자동 관측을 보류하고 다시 확인하도록 한다. RFC1918 여부만으로 개인 소유망임을 판별할 수 없어 사용자 확인을 함께 요구한다. 물리 Ethernet/Wi-Fi의 확인된 사설 `/24`~`/30`만 허용하고 VPN·가상 어댑터·공인망·넓은 네트워크는 제외한다.

동일 상태가 반복되면 하나의 자동 관측 구간에 `occurrences`와 `lastObservedAt`을 갱신한다. 주소·상태·발견 방법·오류 정보가 달라지면 새 구간을 저장한다. 발견 횟수는 실제 로컬 인터페이스·Neighbor 관측·응답이 확인된 기록을 합산한다. 음성 탐색 결과나 미응답만으로 발견 횟수를 늘리지 않는다. 최초 시각과 사용자 이름을 보존하고 사라진 후보도 자동 삭제하지 않는다.

원본 Discovery 관측은 원본 ID로 중복 통합을 방지한다. 자동 관측은 별도 출처 `AUTOMATIC_PASSIVE`로 구분하며 가짜 세션 ID를 부여하지 않는다. 주소별 최초/최근 시각과 기록 횟수를 상세 화면에서 조회한다.

IP 또는 MAC 하나로 원격 장비를 자동 병합하지 않는다. DHCP 변경·비공개 Wi-Fi MAC 변경 후보는 별도 보관하고 겹치는 식별 정보가 있으면 관련 가능성을 안내한다. 실행 PC는 기존 로컬 역할 식별 정책을 유지하므로 PC 주소가 바뀐 경우 같은 로컬 후보의 주소 이력을 보존한다. 다른 후보의 이름을 자동 복사하지 않는다.

## 화면과 상태 판단

| 탭/상태 | 의미 |
| --- | --- |
| 전체 기록 | 저장된 후보, 과거 및 이전 네트워크 포함 |
| 최근 응답 | RESPONDING이며 실제 RESPONDED 근거와 2분 이내 응답 시각이 있는 후보 |
| 과거 관측 | 마지막 발견 후 15분 초과 또는 이전 네트워크 후보 |
| 새로 발견한 장비 | 24시간 이내 최초 발견한 사용자 미확인 후보 |
| LOCAL | 현재 실행 PC로 확인된 후보 |
| OBSERVED | 최근 로컬 관측 근거가 있으나 실제 최근 Ping 응답 확정은 아님 |
| STALE | 현재 네트워크에서 마지막 발견 후 15분 초과 |
| UNKNOWN | 현재 네트워크/수집 근거로 상태를 확인할 수 없음 |

Neighbor의 `STALE` 캐시 상태도 현재 접속을 확정하지 않는다. 수집 실패와 Ping 미응답을 Wi-Fi 연결 해제로 표시하지 않는다. 상단 요약은 현재 LAN 기준이며 전체 기록 탭과 범위가 다를 수 있다. 자동 관측의 마지막 시각과 수동 Discovery의 마지막 탐색 시각을 구분한다.

이전 Discovery 이력 가져오기는 접힌 **이전 Discovery 이력 통합 · 기록 관리** 안으로 통합했다. 기존 테마와 Dashboard 발견 장비 요약, 등록된 Device만 사용하는 Topology를 유지한다.

기존 STOMP `/topic/connected-devices`를 그대로 사용하고 자동 관측·설정·삭제·초기화 변경 사유를 추가했다. Provider가 저장 버전과 생성 시각으로 역순 응답을 방지한다. 후보 알림을 기존 알림 화면에 별도로 표시하고 후보 상세로 이동할 수 있다. 반복 관측은 같은 후보에 대한 신규 알림을 만들지 않는다. DHCP·MAC 변경에 따른 새 후보 가능성은 안내한다.

## 기록 삭제와 데이터 보호

- 개별 삭제는 대상·삭제 범위를 표시하고 체크박스와 후보 버전을 확인한다. 후보 이름, Connected 관측 이력과 해당 후보 알림을 지운다.
- 전체 초기화는 서버의 범위 미리보기, 목록 revision, 체크박스와 정확한 **전체 관측 기록 초기화** 문구를 요구한다. 초기화하면서 자동 관측도 중지한다.
- 기존 Device, Ping, 트래픽 및 Discovery 원본을 삭제하지 않는다. 삭제한 과거 원본은 해시 표식과 원본 ID 경계로 다시 가져오지 않는다. 이후 새 관측이 있으면 새 후보가 될 수 있다.
- 중지·재승인·개별 삭제·초기화 중 진행 중이던 자동 조회 결과는 승인 세대를 재검사해 반영하지 않는다.
- 실제 장비 식별 정보를 외부 DNS/OUI 서비스로 전송하지 않는다. Mock/테스트 데이터는 실제 PostgreSQL에 저장하지 않았다.

## DB 및 API

기존 `ddl-auto=update` 구성을 유지한다. 새 정책·삭제 표식 테이블과 구간 출처·횟수·최근 시각·초기화 경계를 추가한다. `db/observation-history-postgresql.sql`은 기존 관측 테이블의 원본 ID/세션 ID를 자동 관측에서 NULL로 둘 수 있도록 제약만 완화한다. 테이블이 없으면 건너뛰고 잠금 대기는 5초로 제한한다. 실제 검증 서버는 기존 DB에서 변경을 적용한 후 `ddl-auto=validate`로 재시작했다. DB 초기화는 하지 않았다.

| 요청 | 동작 |
| --- | --- |
| POST `/api/connected-devices/observation-policy` | 현재 fingerprint와 개인 LAN 확인으로 자동 관측 활성화 |
| DELETE `/api/connected-devices/observation-policy` | 자동 관측 중지 |
| GET `/api/connected-devices/deletion-preview` | 초기화 대상 수와 revision 조회 |
| DELETE `/api/connected-devices/{id}` | 승인과 version을 확인해 개별 관측 기록 삭제 |
| DELETE `/api/connected-devices/history` | 승인·revision·확인 문구를 검사해 전체 관측 기록 초기화 |

스냅샷에는 `automaticObservation`, 장비에는 `discoveryCount`, 상세에는 `addressHistory`를 추가했다. 이력에는 `source`, `occurrences`, `lastObservedAt`이 포함된다. 기존 관측 구간은 1회로 취급한다. 목록은 최근 1,000개, 상세는 최근 100구간, 관련 후보는 20개, 알림은 최근 50개까지 표시하며 DB의 과거 기록은 보존한다.

## 검증 결과

| 검증 | 결과 |
| --- | --- |
| 백엔드 전체 자동화 | 155개 통과, 실패 0 · 기존 143개 + 신규 12개 |
| 실행 JAR | `bootJar` 통과 |
| 프론트엔드 | 60개 통과, TypeScript/Vite 빌드·ESLint 통과 |
| Chrome Mock | 6개 흐름 통과, JavaScript 예외 0 |
| Chrome 실제 조회 | 누적 기록·자동 구간·알림·390px 화면 통과, 변경 요청 없음 |
| 실제 PostgreSQL/Windows | 재시작 후 승인/기록 보존 및 120초 반복 수동 관측 확인 |

백엔드 신규 테스트는 최초/반복 관측, 미발견 시 보존, 원본 중복, 사용자 이름, DHCP/비공개 MAC 후보, 정책·스케줄러·권한 회수·진행 중 결과 폐기, 서비스 재구성, 개별 삭제·전체 초기화·옛 원본 재유입 방지를 검증한다. 기존 Discovery·Ping·진단 테스트도 포함한다. 프론트엔드는 네 탭의 실제 응답 기준과 누적 횟수·자동 출처·WebSocket 검증을 추가했다. Chrome Mock의 이름 수정·등록·삭제·초기화 요청은 가로채 처리하므로 실제 장비 데이터에는 영향을 주지 않았다.

부분 커밋 검증은 사용자 Dashboard 변경을 제외한 `git write-tree`/`git archive` 작업 트리에서 수행했다. 백엔드의 첫 staged 실행은 Windows 네이티브 메모리 부족으로 중단됐고, 그 실패 직후 커밋을 먼저 생성한 순서상 실수가 있었다. 이후 **동일 커밋 트리**에서 테스트 JVM 256MB/CPU 2개, Gradle 192MB/단일 worker로 제한해 155개 전체와 bootJar를 다시 실행해 통과했다. 이 제한은 검증용 임시 init script에만 적용했으며 앱 빌드 설정은 바꾸지 않았다. Chrome도 제한된 실행 환경에서 `Page.enable`이 시간 초과되어, 승인된 로컬 실행으로 동일 테스트를 다시 통과했다.

실제 검증에서 기존 PC·공유기 후보 2개의 발견 횟수가 각각 **3회 → 5회**로 증가했다. PC의 **19:04:46~19:06:48 KST** 두 관측은 자동 구간 하나에 누적됐다. Neighbor 캐시에서 추가 후보 1개가 관측돼 총 3개 후보와 후보 알림 2개가 됐으며, 기존 알림은 유지되고 반복 관측의 중복 알림은 없었다. 기존 Device ID·이름·수집 설정, 최초 발견 시각·사용자 이름과 Discovery 원본 5회는 보존됐다. 실제 능동 범위 탐색·SNMP·장비 삭제·전체 초기화·네트워크 단절은 실행하지 않았다.

검증용 서버를 종료해도 승인 설정은 DB에 남는다. 정상 백엔드를 실행하면 승인한 fingerprint가 같은 경우 자동 관측을 재개한다. 변경된 네트워크에서는 화면에서 다시 확인한다.

## 변경 파일과 커밋

백엔드 `connected/`: `ConnectedCandidate`, `ConnectedCatalog`, `ConnectedController`, `ConnectedErasure`/Repository, `ConnectedEventRepository`, `ConnectedInventory`, `ConnectedModels`, `ConnectedObservation`/Repository, `ObservationPolicy`/Repository/View, `ObservationProperties`, `PassiveObservationService`. 기존 `discovery/DiscoveryService`, `DiscoveredDeviceRepository`도 공유 조회를 위해 확장했다. 리소스는 `application.properties`, `db/observation-history-postgresql.sql`, 테스트는 `ObservationHistoryTest`, `application-test.yaml`이다.

프론트엔드: `src/api/connectedApi.ts`, `src/types/connected.ts`, `src/utils/connected.ts`, `src/pages/ConnectedDevicesPage.tsx`, `AlertsPage.tsx`, `src/components/connected/AutomaticObservation.tsx`, `ObservationDeletion.tsx`, `ConnectedCandidateAlerts.tsx`, `ConnectedDetail.tsx`, `connected.css`, `tests/connected.test.mjs`, `scripts/connected-browser-checks.mjs`, `browser-smoke.mjs`.

- `91ce6ae` `feat: 누적 관측 횟수와 자동 수동형 수집 및 기록 삭제 보호 추가` — 백엔드, 신규 12개 및 전체 155개·bootJar 검증.
- `e4958d9` `feat: 누적 관측 이력 탭과 자동 관측 및 삭제 확인 화면 추가` — 네 탭·자동 관측·삭제 확인·알림 화면, 60개 테스트·빌드·린트·Chrome 검증.

기존 사용자 `DashboardPage.tsx` 변경은 수정하거나 커밋하지 않았다. 원격 push 및 merge는 수행하지 않았다.

## 확인할 수 없는 정보

Neighbor 캐시는 공유기 전체 접속 명단이 아니다. 화면은 실제 Wi-Fi 접속·연결 해제·유선/무선 방식·제조사·같은 기기 여부를 추측하지 않는다. 캐시에 없는 기기와 브라우저/백엔드가 모두 꺼진 동안의 활동은 복구할 수 없다. 실제 DHCP 변경과 MAC 랜덤화는 강제로 유발하지 않고 격리된 테스트에서 검증했다. 장기간 성능, 다중 백엔드 인스턴스 운영, 대량 이력의 서버 페이지 이동은 이번 로컬 검증 범위 밖이다.
