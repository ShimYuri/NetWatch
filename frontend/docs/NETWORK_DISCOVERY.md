# Network Discovery 개발 및 검증 기록

2026-11-09 · 작업 브랜치 `feat/network-discovery`

## 기존 구조와 재사용

- Backend는 `device`, `monitoring`, `localnetwork`, `diagnostics`, `websocket` 패키지를 사용한다. Device CRUD의 IPv4·중복 검증과 논리 삭제를 유지했다.
- Diagnostics의 `LocalNetworkInventory`를 재사용하여 실제 기본 경로의 인터페이스·IPv4·접두 길이·게이트웨이를 읽는다. 환경의 IP를 코드에 고정하지 않았다.
- 기존 `PingCollector`의 Windows Ping 파싱·실행 제한을 재사용한다. Discovery는 수집기의 전역 종료를 호출하지 않는다.
- Frontend는 공용 MonitoringProvider, DeviceForm, 다크 CSS 토큰, React Flow 토폴로지를 재사용한다. 발견 후보는 MonitoringProvider에 들어가지 않는다.
- 등록 이후 기존 `/topic/inventory`, `/topic/metrics`, `/topic/devices`, 이벤트 경로를 이용한다. 탐색 전용 WebSocket은 만들지 않았다.
- 작업 시작 때부터 있던 `DashboardPage.tsx`의 사용자 변경은 수정·stage·커밋하지 않았다.

## 사용 방법

1. 기존 방식으로 PostgreSQL, 최신 백엔드, 프론트엔드를 실행한다. 이전 JAR가 실행 중이면 종료한 후 `backend\gradlew.bat bootRun`으로 최신 코드를 실행한다. 8080 서버를 중복 실행하지 않는다.
2. 사이드바의 **네트워크 탐색**에서 현재 인터페이스와 범위를 확인한다. 페이지 진입·자동 갱신은 정보를 조회하며 탐색을 시작하지 않는다.
3. 기본 **이웃 캐시 조회**는 `Get-NetNeighbor`와 로컬 인터페이스 정보를 읽는다. Ping을 보내지 않는다.
4. 필요할 때 **능동 ICMP 탐색**을 펼쳐 표시된 범위에 대한 소유·관리 권한과 요청 전송에 동의한 뒤 실행한다. 최대 /24 범위이며 주소를 임의로 입력하여 범위를 넓힐 수 없다.
5. 진행률과 미검사 수를 확인한다. **탐색 취소** 후에도 완료된 관측은 이력에 남는다. 화면을 이동해도 승인한 서버 작업은 취소·완료·전체 시간 제한까지 계속된다.
6. 후보의 IP·출처·MAC을 검토하고 **관제 등록**을 누른다. 기존 등록 폼에서 종류·이름 등을 확인한 뒤 저장한다. 등록 시 초기 상태는 UNKNOWN이고 이후 기존 주기 수집기가 상태를 판단한다.

캐시는 과거 통신의 흔적이다. Neighbor 상태 Reachable도 현재 온라인 보증이 아니다. 캐시 행의 마지막 관측 시각은 **캐시를 읽은 시각**이며 실제 마지막 통신 시각은 제공하지 않는다. ICMP 미응답은 장비 부재나 고장을 확정하지 않는다.

## 범위 보호와 실행 제한

| 항목 | 동작 |
| --- | --- |
| 허용 인터페이스 | 활성 기본 경로와 일치하는 실제 Ethernet/Wi-Fi. VPN·가상·종류 불명·동순위 기본 경로는 허용하지 않음 |
| 허용 주소 | RFC1918 전체 범위 안에 드는 실제 연결 서브넷. 공인망·링크 로컬·멀티캐스트·루프백 제외 |
| 수동 캐시 | 현재 인터페이스와 사설 서브넷의 유효한 유니캐스트 IP/MAC만 표시. 불완전·브로드캐스트 행 제외 |
| 능동 범위 | 실제 접두 길이가 /24보다 크면 그대로 사용. /23 등 더 큰 LAN은 실행 PC가 속한 /24로 축소 |
| 대상 제외 | 네트워크 주소·브로드캐스트·실행 PC 주소. /24는 최대 253개 IP |
| 승인 | `approved=true`, 현재 fingerprint, 서버가 제시한 정확한 CIDR 필요. 변경된 인터페이스·주소·접두 길이·게이트웨이는 이전 승인 거부 |
| 경로 검증 | 각 배치 전 기본 경로 및 모든 대상의 최장 접두 경로 검증. 다른 인터페이스·다음 홉·VPN 상세 경로·동순위 모호 경로는 중단 |
| 실행 중 변경 | 각 요청 전 Java 인터페이스 조회로 연결·IP·접두 길이·이름 확인. 변경 시 NETWORK_CHANGED로 종료 |
| 요청 제한 | 동시 최대 4개, 실제 Ping 시작 간격 최소 250ms, 서버 실행기 1개, 능동 재실행 기본 30초 대기 |
| 시간 제한 | 기본 요청 2.5초, 전체 300초. Windows 캐시/경로 명령은 5초, 출력 128KiB 제한 |
| 취소·종료 | 소유한 작업·Future·명령만 정리. 완료 관측 보존, 미검사 수를 실패 장비 수로 바꾸지 않음 |

현재 기본 경로를 자동 감지하는 방식이다. 다른 서브넷이나 VPN을 임의로 선택하는 기능은 제공하지 않는다. OS 경로 검증과 패킷 전송은 원자적 연산이 아니므로 네트워크가 급변할 때 이미 전송 중인 요청이 끝날 수 있다. 다음 검사에서 변경을 감지해 이후 전송을 중단한다.

범위 fingerprint는 승인된 네트워크 스냅샷을 대조하는 식별값이며 인증 토큰이 아니다. 기존 서비스와 동일하게 신뢰하는 Windows 로컬 환경을 전제로 한다. 서버를 외부에 공개하지 않는다.

## 구조와 저장

```text
DiscoveryPage → DiscoveryController → DiscoveryService
                                     ├─ LocalNetworkInventory (기존 인터페이스/기본 경로)
                                     ├─ WindowsDiscoveryReader (읽기 전용 이웃 캐시/경로)
                                     ├─ DiscoveryRouteGuard / Ipv4Subnet
                                     ├─ PingCollector (승인된 능동 탐색만)
                                     └─ DiscoveryStore → PostgreSQL
후보 검토 → 기존 POST /api/devices → 기존 관제/이벤트/WebSocket/토폴로지
```

- `discovery_sessions`: 모드, 범위, 승인 시각, 시작·종료·제한 시각, 진행 카운터, 상태, 버전.
- `discovered_devices`: 세션별 IP/MAC/종류/발견 방식/응답/오류/지연/관측 시각/근거. 세션 FK만 가진다. Device로 자동 승격하지 않는다.
- 동일 세션의 완전히 같은 캐시 행만 제거한다. 같은 IP의 다른 MAC, 같은 IP의 다른 출처, 다른 세션의 관측은 보존한다. IP/MAC 하나로 장비 동일성을 확정하지 않는다.
- 종류는 UNKNOWN을 지원한다. 게이트웨이 주소만으로 ROUTER 종류를 확정하지 않는다. 로컬 PC는 직접 인터페이스 관측이므로 COMPUTER로 표시한다.
- 현재 동일 IP의 Device 유무를 조회하여 중복 표시한다. 보관된 Device의 IP도 기존 중복 방지 정책에 따라 등록을 차단한다.
- 주기 수집과 구분되는 수동 실행이다. 백그라운드 자동 탐색·DNS 역방향 조회·포트 검사·SNMP 요청은 없다.
- 서버 중단 후 남은 실행 상태는 저장된 deadline 이후 INTERRUPTED로 정리한다. 이력과 완료 관측은 삭제하지 않는다.
- UI는 진행 중 상세를 1초, 범위·최근 이력을 5초마다 조회한다. 언마운트 시 조회·타이머를 정리한다. POST 자동 재전송은 하지 않는다.

## API

| 메서드 | 경로 | 용도 |
| --- | --- | --- |
| GET | `/api/discovery/scope` | 현재 범위·fingerprint·허용 여부·제한 설정 |
| POST | `/api/discovery/passive` | `{ "fingerprint": "현재 값" }`로 캐시 조회, 202 |
| POST | `/api/discovery/active` | `{ "approved": true, "fingerprint": "현재 값", "cidr": "제시된 범위" }`, 202 |
| GET | `/api/discovery/sessions?before={id}` | 최근 30건. before로 이전 이력 조회 가능 |
| GET | `/api/discovery/sessions/{id}` | 진행률·전체 후보·저장된 상세 |
| POST | `/api/discovery/sessions/{id}/cancel` | 진행 중 탐색 취소. 종료된 요청은 저장 결과 반환 |

승인 누락 400, 범위 변경·실행 중복 409, 재실행 간격 429, 없는 이력 404를 구분한다. 공통 예외 응답을 유지했다.

설정은 기존 `application.yaml`을 수정하지 않고 Spring Boot 실행 인자로 조정할 수 있다.

| 설정 속성 | 기본값 | 허용 범위 |
| --- | --- | --- |
| `netwatch.discovery.concurrency` | 4 | 1~4 |
| `netwatch.discovery.requests-per-second` | 4 | 1~4 |
| `netwatch.discovery.probe-timeout-ms` | 2500 | 100~3000 |
| `netwatch.discovery.total-timeout-ms` | 300000 | 1000~600000 |
| `netwatch.discovery.cooldown-ms` | 30000 | 1000~3600000 |

예: `.\gradlew.bat bootRun --args="--netwatch.discovery.concurrency=2 --netwatch.discovery.requests-per-second=2"`. 주소와 IP 범위는 설정값으로 고정하지 않고 현재 네트워크에서 계산한다.

## 검증과 제한

- Backend 자동화 94개와 bootJar 빌드가 통과했다. 운영 DB와 분리한 H2에서 Windows 이웃 파싱, private CIDR, VPN/기본 경로 변경, 승인 누락, 범위 변경, 요청 속도·동시 수, 제한 시간, 취소, 부분 저장, 후보 등록·중복, 기존 수집 서비스 연결을 Mock Ping으로 검증했다.
- 저장과 취소가 동시에 세션 버전을 갱신하여 발생하는 낙관적 잠금 충돌을 회귀 테스트로 재현했다. 갱신 트랜잭션에 짧은 행 잠금을 적용하고 동시 작업을 8회 반복하여 관측 보존과 취소 완료를 검증했다.
- Frontend 단위 테스트 38개, 빌드, ESLint 통과. 기존 사용자 Dashboard diff를 제외한 **실제 staged 트리**로 검증했다.
- Chrome Mock 흐름 5개: 초기 자동 실행 차단, 범위 승인, 캐시/미응답 의미, 검색·상세·기존 폼 등록, 중복 표시, 진행·취소, 네트워크 변경 재승인, API 오류 복구, 모바일, 토폴로지, 단일 소켓. JavaScript 예외 0건.
- Chrome 실제 이력 GET 전용 흐름 2개: 저장 관측과 화면 일치, 새로고침 복원, 기존 소켓 연결. 실제 후보 등록은 수행하지 않았다.
- 실제 Windows Ethernet 기본 경로와 사설 /24를 재조회했다. 수동 캐시 조회에서 PC·게이트웨이 기본 정보 2건과 이웃 캐시 1건이 저장됐다. 관측 행 수는 물리 장비 수가 아니다.
- 실제 PostgreSQL에 추가된 두 테이블의 세션·결과를 저장·조회했다. 기존 Device ID·이름·IP·수집 방식은 전후 동일하다. 기존 테이블 초기화나 레코드 삭제는 없다.
- 최신 JAR로 검증 서버를 재시작한 뒤 세션과 관측 3건이 이전 JSON과 동일함을 확인했다. 주기 수집을 끈 18081 서버와 5186 preview를 사용했고 작업 후 종료했다. 기존 8080/5173 서버는 변경하지 않았으므로 사용 시 백엔드의 최신 코드 재실행이 필요하다.
- **실제 LAN 능동 Ping 탐색은 실행하지 않았다.** 사용자가 현재 범위에 동의한 뒤 로컬 UI에서 별도 확인해야 한다. 실제 DHCP 변경, VPN 전환, 케이블 제거, 공유기 중단은 강제로 수행하지 않았다.
- IPv4/Windows 전용, 최근 이력 UI는 30건이다. 장기 보관 정책·이전 이력 페이지 UI·MAC 제조사 추정·이름 해석·SNMPv3 수집은 후속 범위다.

재현 명령:

```powershell
cd D:\NetWatch\backend
.\gradlew.bat test bootJar
cd D:\NetWatch\frontend
npm.cmd test
npm.cmd run build
npm.cmd run lint
# 최신 서버와 프론트엔드를 실행한 후 (능동 탐색/등록은 Mock)
npm.cmd run test:browser -- --discovery
# 수동 조회 이력이 있는 로컬 서버의 GET 전용 화면 검증
npm.cmd run test:browser -- --discovery-live
```

## 기능 커밋

| 해시 | 메시지 | 검증 |
| --- | --- | --- |
| `5b76f5a` | `feat: 사설망 탐색 범위 보호와 Windows 이웃 캐시 조회 추가` | staged Backend 78개 |
| `4bb82f8` | `feat: 승인 기반 장비 탐색과 취소 및 이력 API 구현` | staged Backend 93개·bootJar |
| `150e7d3` | `feat: 네트워크 탐색 화면과 선택 장비 관제 등록 연동` | staged Frontend 38개·빌드·린트·Chrome Mock 5개/실제 조회 2개 |
| `6154b75` | `fix: 탐색 결과 저장과 취소 요청의 동시 갱신 충돌 방지` | staged Backend 94개·bootJar |

GitHub push와 브랜치 merge는 수행하지 않았다. 최신 동시성 보완·문서 커밋은 Git 이력에서 확인할 수 있다.

검증 중 임시 H2 시연 서버가 Windows 가상 메모리 부족으로 시작하지 못한 적이 있다. 이미 빌드한 JAR에 힙 상한을 적용한 별도 서버로 실제 수동 조회를 확인했고, UI 장애·능동 탐색·등록 검증은 API를 가로채는 Mock으로 분리했다. Vite 개발 모듈을 API로 잘못 가로채던 브라우저 테스트도 실제 `/api` 경로만 처리하도록 수정했다. 최종 검증은 staged 프로덕션 번들의 preview에서 통과했다.
