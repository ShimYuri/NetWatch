# 실제 Windows 로컬 관제 전환 · 2026-11-09

## 전환 결과

운영 샘플 자동 생성과 가상 메트릭 생성을 중단하고, 소유한 공유기와 실행 PC를 실제 관제 대상으로 연결했습니다. 기존 Dashboard·React Flow 토폴로지·다크 테마·Device CRUD·Diagnostics·공용 STOMP 연결을 유지했습니다. 새 의존성은 추가하지 않았습니다.

| 대상 | DB id | 종류 | 수집 방식 | 출처 |
| --- | --- | --- | --- | --- |
| LG U+ GAPD-7300 | 5, 기존 ID 유지 | ROUTER | Windows ICMP Ping | REAL |
| NetWatch Local PC | 6 | COMPUTER | 로컬 인터페이스·IPv4·기본 경로 | REAL |

공유기 이름은 사용자가 등록한 이름을 보존한 것이며 모델을 자동 식별한 결과가 아닙니다. PC 주소·서브넷·게이트웨이는 현재 Windows 관측값으로 사용하고 소스 코드에 실제 주소를 고정하지 않았습니다. 실제 주소와 상세 진단 결과/화면 자료는 Git에 추가하지 않았습니다.

## 샘플 조사와 데이터 보호

초기 운영 DataInitializer는 Main Router·Core Switch·Access Switch·Monitoring Server 4대를 만들었습니다. 기본 활성화였으므로 빈 DB를 다시 실행하면 같은 샘플이 생길 수 있었습니다. SimulationCollector는 운영 클래스패스에서 CPU·Memory·Traffic을 생성할 수 있었습니다. 프론트엔드의 실시간 화면은 API/WS 기반이었으며, browser-smoke 스크립트의 하드코딩 장비와 프레임은 자동화 테스트용이었습니다.

| 비활성 대상 | id | 식별 근거 |
| --- | --- | --- |
| Main Router | 1 | 초기 이름/호스트명. IP가 바뀌어 사용자에게 확인했고 샘플로 확인받음 |
| Core Switch | 2 | 초기 이름·IP·호스트명이 모두 일치 |
| Access Switch | 3 | 초기 이름·IP·호스트명이 모두 일치 |
| Monitoring Server | 4 | 초기 이름/호스트명. IP가 바뀌어 사용자에게 확인했고 샘플로 확인받음 |

전체 PostgreSQL을 pg_dump custom 형식으로 백업하고 pg_restore의 목록 조회와 SHA-256으로 복사본을 확인했습니다. 최종 백업은 `%LOCALAPPDATA%\NetWatch\backups\before-live-20261109-201704.dump`입니다. 백업에는 실제 데이터가 있으므로 로컬에 보관하며 Git에 넣지 않습니다.

metric_history와 monitoring_events가 devices를 참조하는 외래키를 확인했습니다. 승인받은 1~4번 레코드의 id·이름·주소·호스트명을 다시 대조하고, 트랜잭션 안에서 `deleted=true`로 변경했습니다. **물리 삭제 0건**입니다. 비활성화 시점의 장비 5행·메트릭 43,769행·이벤트 23행을 그대로 보존했습니다. 이후 실제 관측과 PC 등록에 따른 새 기록만 추가됩니다. 샘플의 ACTIVE 이벤트도 고장 복구로 위장해 바꾸지 않고 원본 상태로 보존했습니다.

일반 장비·지표·Alert·이벤트 조회와 새 Diagnostics 분석에서는 보관한 샘플을 제외합니다. 정리 전 진단 세션은 당시 관측 기록이므로 수정하거나 삭제하지 않았습니다. 과거 진단은 발생 시각을 확인하고, 현재 네트워크는 새로 실행한 진단으로 판단해야 합니다. 이번 정리 후 생성한 진단에는 샘플 근거가 없음을 확인했습니다.

## 운영과 Fixture의 분리

- DataInitializer와 SimulationCollector 구현을 `backend/src/test/java`로 이동했습니다. 운영 JAR에 두 클래스가 없음을 검사했습니다.
- 운영 빈 DB는 장비를 자동 생성하지 않습니다. `netwatch.seed.enabled=true`를 지정해도 운영 JAR에 생성기 자체가 없습니다.
- 운영 API는 SIMULATION 등록을 거부하고 기존 시뮬레이션 장비/이벤트도 실제 관제 조회에서 제외합니다. 수집기 구현이 없으면 생성 데이터를 전송하지 않습니다.
- 운영 Device Form에는 시뮬레이션 선택이 없습니다. test 프로필의 H2 demo에서만 Fixture를 사용할 수 있습니다.
- `scripts/browser-smoke.mjs`의 가상 장비·Mock 진단·주입 WebSocket 메시지는 테스트에만 존재합니다. 운영 화면은 이를 불러오지 않습니다.
- 자동 샘플 정리 스크립트를 서버 시작에 넣지 않았습니다. 향후 사용자가 등록한 동명 장비를 이름만 보고 정리하지 않습니다.

## Windows 네트워크 정보와 DHCP

기존 Diagnostics NetworkProbe를 재사용합니다. Java NetworkInterface에서 IPv4/CIDR·연결 여부를 읽고, 고정된 읽기 전용 PowerShell 명령으로 Get-NetAdapter/Get-NetIPInterface/Get-NetRoute 정보를 함께 조회합니다. 명령에 사용자 입력을 삽입하지 않습니다.

활성 IPv4 기본 경로의 RouteMetric+InterfaceMetric 최솟값과 연결된 인터페이스를 우선합니다. Windows의 숫자 InterfaceType·Virtual·HardwareInterface 메타데이터로 Ethernet·Wi-Fi·VPN/터널·가상 어댑터를 구분하며 식별하지 못하면 UNKNOWN으로 표시합니다. 실제 환경에서는 Ethernet을 확인했습니다. 동순위 기본 경로나 경로 조회 오류는 게이트웨이 UNKNOWN으로 남깁니다.

GET `/api/local-network`는 인터페이스 목록·선택 인터페이스·IPv4·접두 길이·서브넷 마스크·게이트웨이·연결 여부·확인 시각·오류·경로 제한 사항을 반환합니다. 3초 캐시로 같은 순간의 중복 시스템 명령을 줄이고, 화면의 **네트워크 재조회** 또는 주기적 수집으로 DHCP 변경을 확인합니다. 조회 실패 시 임의 주소를 만들지 않습니다.

단일 인터페이스에 여러 IPv4가 있으면 목록 전체와 대표 주소를 표시합니다. VPN 분할 경로·정책 라우팅·더 구체적인 목적지 경로의 실제 출구까지 확정하는 기능은 아닙니다. IPv6는 이번 범위에 포함하지 않습니다.

## 실제 관제 대상 연결

Dashboard 또는 Devices 상단의 네트워크 정보에서 소유·관리 대상임을 확인한 후 **실제 관제 대상 연결**을 누릅니다.

1. 현재 IPv4·게이트웨이가 확인돼야 등록할 수 있습니다. 화면에서 확인한 게이트웨이가 서버의 최신 관측과 달라졌으면 409로 다시 확인하게 합니다.
2. 현재 게이트웨이 IP에 이미 등록된 장비가 있으면 같은 ID·이름·이력을 유지하고 ROUTER/PING으로 연결합니다. 없으면 `기본 게이트웨이`라는 장비를 만듭니다.
3. Local PC는 COMPUTER/LOCAL_INTERFACE로 등록하고 `LOCAL_HOST` 역할로 식별합니다. 원격 장비에 이 모드를 수동 지정할 수 없습니다.
4. 재실행 시 같은 역할의 장비를 재사용합니다. 기존 장비와 주소가 충돌하면 덮어쓰지 않고 409로 보고합니다.
5. PC의 DHCP 주소 변경은 같은 ID에 반영하며 새 관측 세션을 시작합니다. 기존 메트릭 행은 유지하고 첫 새 표본부터 현재 세션에서 조회합니다. 기존 inventory 토픽으로 주소 변경을 알립니다.
6. 게이트웨이 주소가 바뀌면 `GATEWAY_MAPPING_CHANGED`와 화면 안내를 표시합니다. 이전 주소에 계속 Ping하거나 새 주소에 자동으로 재매핑하지 않습니다. 사용자가 **게이트웨이 매핑 확인**을 승인해야 변경합니다.

관리 대상의 IP·종류·수집 방식은 일반 수정 폼에서 잠급니다. 장비명 수정과 일반 소유 장비 CRUD는 유지합니다. 보관된 장비의 IP는 기존 중복 방지 정책에 따라 재사용이 차단됩니다. 보관 장비 복원 UI는 아직 없습니다.

## 측정 의미

| 값 | 공유기 및 일반 PING 장비 | Local PC |
| --- | --- | --- |
| 연결 판단 | 실제 ICMP 응답 관측 | 실제 인터페이스·IPv4·기본 경로 |
| 응답 시간 | Windows Ping 응답. 0은 1ms 미만 | null, 측정 미지원 |
| 패킷 손실 | 최근 최대 100개 실제 ICMP 시도 기준 | null, ICMP를 전송하지 않음 |
| CPU/Memory/Traffic | null, 별도 수집기 없음 | null, 이번 인터페이스 관측에서 수집하지 않음 |
| 측정·마지막 정상 확인 | 실제 수집 시각 저장 | 실제 인터페이스 확인 시각 저장 |
| 연속 실패 | 유효한 응답 실패 횟수 저장 | 유효한 연결/IPv4 관측 실패 횟수 저장 |

운영 기본 주기는 **수집 한 순회 후 10초 대기**이며 실제 간격에는 장비별 수집 시간이 더해집니다. test demo만 2초 간격을 사용합니다. 매 PING 시도와 LOCAL_INTERFACE 관측을 PostgreSQL에 저장하고, DB 커밋 후 기존 metrics/devices 토픽으로 전송합니다.

수집 오류는 네트워크 실패 횟수나 ICMP 손실률에 넣지 않습니다. 로컬 인터페이스는 연결/IPv4 없음과 조회 오류를 구분하고, 활성 인터페이스는 있으나 기본 경로가 불명확하면 UNKNOWN으로 표시합니다. 인터페이스가 연결됐다는 사실은 모든 외부 서비스가 정상임을 보장하지 않습니다.

30초 넘게 관측이 비면 연속 실패·메모리 손실 창을 재설정하고 첫 새 표본에 수집 공백을 기록합니다. 서버가 꺼진 동안 가짜 실패 표본을 생성하지 않습니다. 누적 기간별 성공률은 DB의 실제 ICMP 표본 수를 기준으로 계산합니다. 인메모리 최근 100회 손실 창은 재시작 후 새로 시작합니다.

Dashboard 통계는 실제 장비와 최신 관측을 사용하고, 오래된 표본은 정상/장애로 확정해 더하지 않습니다. 토폴로지도 오래된 상태를 관측 대기로 표현합니다. 이벤트의 **열린 경과 시간**에는 관측 공백이 포함될 수 있어 실제 장애의 연속 지속 시간으로 단정하지 않습니다.

## 화면·실시간·Diagnostics

- Dashboard: 동적 네트워크 정보, 실제 장비 통계, 기존 토폴로지와 선택 패널, 실제 Ping 품질 또는 로컬 인터페이스 이력.
- Device Detail: 공유기는 지연/손실 그래프와 기간 품질, PC는 인터페이스 관측 이력. 미지원 값은 null/측정 미지원으로 표현합니다.
- Topology: 실제 등록 장비만 표시합니다. 이번 구성에는 자동 연결선을 만들지 않았습니다. 사용자의 기존 연결/배치는 그대로 두고 제외 장비와 관련된 항목만 화면에서 숨깁니다. DHCP 주소 변경 시 IP를 포함한 기존 배치 키의 동작에 따라 배치/연결 재확인이 필요할 수 있습니다.
- WebSocket: 기존 공용 연결을 유지했습니다. 새 별도 연결은 없습니다. LOCAL_INTERFACE의 null 지연·손실을 검증하며 허구의 0은 거부합니다.
- Diagnostics: 기존 인터페이스·게이트웨이·외부 TCP·DNS 검사를 유지합니다. 장비 보조 분석에는 현재 세션의 신선한 실제 PING 표본만 사용하고 비활성 샘플·시연·수집 오류·오래된 데이터는 제외합니다. 관측 근거에 REAL/PING과 시각을 표시합니다.

## 검증

| 항목 | 결과 |
| --- | --- |
| 운영 Fixture 제거 커밋 | staged 스냅샷 H2 테스트 54개·bootJar 통과. 생성기/시뮬레이터 클래스가 운영 JAR에 없음 |
| 최종 Backend | staged 스냅샷 **64개 통과**, bootJar 통과 |
| Frontend | staged 스냅샷 **30개 통과**, TypeScript/Vite build·ESLint 통과 |
| 기존 관제 Chrome | H2 **14개 흐름 통과** |
| Diagnostics Mock Chrome | **6개 흐름 통과** |
| 실제 관제 Chrome | **5개 읽기 전용 흐름 통과**: 실제 대상·두 수집 방식 WS·상세·시뮬레이션 제외·모바일 |
| 서버 중단/재연결 Chrome | **2개 흐름 통과**: 시계 주입 노후화 표시·직접 실행한 서버 재시작 후 단일 소켓/장비 복원 |
| 실제 공유기/PC | 공유기 ICMP 응답 및 실제 PC Ethernet·IPv4·서브넷·게이트웨이 확인. 양쪽 ONLINE |
| 실제 PostgreSQL | 실제 두 수집 방식 저장, 샘플 비활성 유지, ID 5·6과 진단 결과의 재시작 후 보존 확인 |
| 정리 후 Diagnostics 1회 | 인터페이스·게이트웨이·외부 TCP·DNS PASS, 외부 ICMP 설정상 SKIPPED, 장비 보조 분석은 비교할 이상 근거가 없어 SKIPPED. 샘플 이름 없음 |

브라우저 JavaScript 예외는 0건입니다. 실제 장애를 강제로 만들지 않았습니다. 연결 단절·오류·복구, DHCP 주소 변경, 게이트웨이 변경, 주소 충돌 및 관제 공백의 예외 처리는 Mock/H2로 검증했습니다. 실제 DHCP 임대 변경·어댑터 비활성화·공유기 재부팅·VPN 다중 경로는 실행하지 않았습니다.

테스트 중 예외를 주입한 Mock 재설정은 doReturn을 사용하도록 고쳤고, DHCP 변경 직후 새 세션보다 첫 표본 시각이 앞서는 문제는 관측 완료 후 시각을 기록하도록 보정했습니다. 백업 경로 메모의 Windows UTF-8 BOM도 적용 전에 제거했으며 그 실패 시점에는 DB가 변경되지 않았습니다.

마지막 기존 5173 주소 검증에서는 디스크 코드와 달리 이전 LiveMetricChart 변환 응답이 제공되어 PC 이력 연동 검사가 실패했습니다. NetWatch Vite 프로세스를 확인하고 재시작한 뒤 최신 분기가 제공되는지 확인했으며, 기존 5173 주소에서 실제 관제 5개 흐름을 다시 실행해 모두 통과했습니다. 미해결 브라우저 실패는 없습니다.

읽기 전용 실제 관제 브라우저 재현:

```powershell
cd D:\NetWatch\frontend
$env:NETWATCH_FRONTEND_URL = 'http://127.0.0.1:5173'
npm.cmd run test:browser -- --live-network
```

이 모드는 실제 두 역할이 등록돼 있어야 하며 GET/화면 조회만 수행합니다. 일반 browser-smoke 기본 모드는 H2 demo 전용이며 운영 DB에 실행하지 마세요. `--resilience`는 검증 서버의 수동 재시작을 기다리는 별도 모드입니다.

## 주요 변경 파일

- Backend `localnetwork/`: Snapshot·Inventory·Registration·Controller 신규 추가.
- Backend `device/`: COMPUTER·LOCAL_INTERFACE·localBinding·lastObservedAt·실제 실패 횟수·DTO/입력 보호.
- Backend `monitoring/`, `metric/`, `websocket/`: 실제 인터페이스 수집·관제 공백·저장·실시간 출처.
- Backend `event/`, `diagnostics/`, `resources/db/`: 보관 샘플 제외·출처/Windows 어댑터 정보·비파괴 enum CHECK 확장.
- Backend `src/test/`: 개발 Fixture 이동과 ProductionPolicyTest·LocalNetworkIntegrationTest.
- Frontend `localNetworkApi`, LocalNetworkPanel·LocalInterfaceHistory·공통 상태/출처·Device Form/Detail·토폴로지·검증 유틸리티·browser-smoke.
- Dashboard는 사용자 함수 분리 변경을 제외하고 수집 방식/빈 화면 안내가 있는 한 줄만 stage했습니다. 기존 사용자 리팩터링은 미커밋 상태로 남아 있습니다.

| 커밋 | 메시지 |
| --- | --- |
| 66967c4 | fix: 운영 샘플 생성과 시뮬레이션 수집 차단 |
| 1fc227a | feat: DHCP 기반 로컬 인터페이스와 실제 장비 수집 연동 |
| 8b36c8b | feat: 실제 네트워크 관제 화면과 인터페이스 이력 연결 |
| e0e4297 | fix: DHCP 변경 직후 첫 관측의 세션 시각 보정 |

문서 커밋은 Git 이력에서 확인합니다. 현재 브랜치는 feat/device-pages이며 push·merge·DB 초기화는 하지 않았습니다.

## 남은 범위

실제 DHCP 전환과 복잡한 VPN/가상 어댑터 조합, IPv6, 대상별 실제 출구 경로, 보관 장비 복원·이력 페이지 이동, DB 장기 보관 정책, SNMP/에이전트 성능 수집은 후속 작업입니다. 자동 네트워크 스캔·설정 변경·가상 성능 생성은 운영 기능에 포함하지 않습니다.

실행은 기존 README의 PostgreSQL → backend bootRun → frontend Vite 순서입니다. 최종 backend는 8080, frontend는 기존 주소 5173에서 새 코드로 재기동해 실제 관제를 유지했습니다. 검증용 H2와 임시 Vite 5186/5187은 종료했습니다. DB 연결 설정 원문과 실제 이력/화면/백업은 커밋하지 않았습니다.

Windows 어댑터 메타데이터 근거: [Microsoft MSFT_NetAdapter](https://learn.microsoft.com/en-us/windows/win32/fwp/wmi/netadaptercimprov/msft-netadapter), [Get-NetAdapter](https://learn.microsoft.com/en-us/powershell/module/netadapter/get-netadapter).
