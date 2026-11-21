# Windows 실측 트래픽 및 SNMP 상세 관제

작업 브랜치: `feat/traffic-snmp-monitoring` · 2026-11-10

최신 재검증과 SNMP 승인 범위 보완은 [구현 확인 보고서](TRAFFIC_SNMP_REVIEW.md)를 참조한다. 아래 검증 횟수와 실측값은 최초 구현 시점의 기록이다.

## 구현 범위

기존 Device CRUD, Ping 상태 판정, Diagnostics, Discovery, 다크 UI, 토폴로지, STOMP 연결을 유지했다. Ping 표본을 CPU·메모리·트래픽으로 해석하지 않고 **인터페이스 트래픽을 별도 메트릭으로 추가**했다.

| 기능 | 구현 |
| --- | --- |
| 실행 PC | Windows `Get-NetAdapterStatistics`의 실제 누적 수신/송신 바이트·패킷·오류·폐기 카운터 |
| 인터페이스 | GUID 식별자, 이름, 연결 상태, 기본 경로 우선, Ethernet/Wi-Fi/VPN/가상 구분 |
| 속도 | 실제 카운터 시각 차이로 bytes/s와 Mbps 계산. 첫 표본·초기화·공백·오류는 null |
| SNMPv3 | SNMP4J 3.13.2, SHA-256/AES-128 `authPriv`, 명시적으로 승인한 장비만 읽기 전용 수집 |
| SNMPv2c | 버전·`allow-insecure-v2c=true`·community를 모두 별도로 설정할 때만 허용. 평문 통신 |
| SNMP MIB | sysDescr, sysUpTime, IF-MIB 인터페이스 목록/상태, 64비트 RX/TX 카운터 우선, 오류·폐기 카운터 |
| 화면 | Dashboard 트래픽 개요, 장비/인터페이스 선택, 5·15·60분 조회, RX/TX 차트, SNMP 상태·승인·중지 |
| 실시간 | 기존 `/ws` 연결의 `/topic/traffic` 구독. Ping 메시지와 별도 검증·타입 사용 |

로컬 PC 트래픽은 공유기 전체 WAN 트래픽이 아니다. SNMP 인터페이스도 WAN 여부나 다른 장비와의 연결을 추정하지 않는다. CPU·메모리는 제조사 MIB를 검증하지 않았으므로 수집 미지원이다.

## 수집과 데이터 모델

```text
등록된 LOCAL_HOST → LocalNetworkInventory → WindowsTrafficReader
승인된 SNMP 장비 → 범위/경로 검증 → Snmp4jReader
    → TrafficRateCalculator → TrafficStore → interface_traffic
                                         → 커밋 후 /topic/traffic
    → 기존 소켓 → TrafficProvider → Dashboard / Detail / Topology 패널
```

- `interface_traffic`는 기존 `metric_history`와 분리한 추가 테이블이다. Device FK, 인터페이스 ID, 출처 `LOCAL_OS`/`SNMP`, 연결 상태, 카운터, 속도, 측정·저장 시각, 수집 상태를 저장한다. 장비·시간 및 장비·출처·인터페이스·시간 인덱스를 추가했다.
- `snmp_enrollments`는 Device별 승인 IP·프로필 ID·네트워크 fingerprint·승인 시각·SNMP 상태·최근 시스템 정보를 저장한다. 비밀번호·community는 저장하지 않는다.
- 기존 PostgreSQL 스키마의 Hibernate update 방식을 유지한다. 새 테이블을 추가하며 기존 Ping enum과 이력은 변경하지 않는다. DB 초기화·기존 데이터 삭제는 하지 않는다.
- 누적 카운터는 DB의 정수 정밀도를 유지하고 API/WS에서는 문자열로 전송한다. JavaScript 부동소수점으로 큰 누적 카운터를 변환하지 않는다. 사람이 읽는 누적량 표시만 KiB/MiB/GiB/TiB로 근사한다.
- 기본 수집 대기 간격은 10초이며 OS 조회 시간이 더해진다. `netwatch.traffic.interval-ms`는 5000~10000ms를 허용한다. OS 조회는 최대 4초, 출력 128KiB, 인터페이스 최대 32개로 제한한다.
- `delta bytes / 실제 경과 초`, `bytes/s × 8 / 1,000,000`으로 계산한다. 30초 초과 공백, 카운터 감소, 부팅/불연속 정보 변경, 인터페이스 재연결 때는 새 기준점을 사용한다. 서버 재시작 직후에도 첫 측정은 속도가 없다.
- SNMP 32비트 카운터는 보존하되 여러 번의 wrap을 확정할 수 없으므로 속도를 만들지 않는다. IF-MIB 64비트 카운터 지원이 필요하다. sysUpTime 감소와 ifCounterDiscontinuityTime 변화를 확인한다.
- 오류·패킷 카운터가 미지원이면 null이다. 로컬 패킷 수는 유니캐스트·멀티캐스트·브로드캐스트 합계다. SNMP 패킷 수는 현재 미수집으로 null이다.

## SNMP 승인과 보안

프로필을 작성하거나 Device의 기존 `snmpEnabled`를 true로 바꾸는 것만으로 요청하지 않는다. **프로필과 별도 장비별 수집 승인**이 모두 있어야 한다.

1. 실제로 관리 권한과 SNMP 지원이 확인된 Device를 기존 CRUD로 등록한다.
2. 백엔드 로컬 설정에 Device ID·확인된 IP·자격 증명을 지정한다.
3. 장비 상세에서 현재 개인 LAN과 대상에 대한 연결 테스트·주기 수집에 동의한다.
4. 서버는 현재 등록 IP, 프로필 IP, 사설 서브넷, 기본 경로, 대상의 직접 연결 경로, 인터페이스를 검증한다.
5. 승인 후 한 번 연결 테스트를 실행하고, 이후 주기 수집 대상으로 사용한다. 네트워크 fingerprint가 변경되면 이전 승인을 거부한다.

SNMP GET/GETBULK만 사용한다. 임의 OID·명령어 입력 API, SET, 포트 스캔, 자동 SNMP 탐색은 없다. 기본 community를 자동으로 선택하지 않는다. 자격 증명은 응답·WebSocket·DB·애플리케이션 로그로 전달하지 않는다. 시험 Agent의 자격 증명은 테스트 소스에서만 사용하는 Fixture다.

요청당 timeout은 250~1500ms, retries는 0~1, 인터페이스는 최대 16개다. SNMP 전송 단계 전체는 6초로 제한하고 부분 수집 결과를 보존한다. 로컬 경로 조회 시간은 별도다. 프론트엔드의 실행 요청 제한 시간은 30초이며 POST를 자동 재전송하지 않는다. 주기 수집은 직렬 실행하며 한 회차에서 최대 8개의 승인 대상을 처리한다. 대규모 다중 장비 스케줄링은 후속 범위다.

SNMP 상태는 `NOT_CONFIGURED`, `CONNECTED`, `TIMEOUT`, `AUTH_FAILED`, `UNSUPPORTED`, `STALE`로 구분한다. SNMP 실패로 Device의 Ping 상태나 기존 장애 이벤트를 바꾸지 않는다. 잘못된 인증에 대해 Agent가 응답을 버리는 경우 TIMEOUT만 관측될 수 있어 인증 실패를 확정하지 않는다. 응답을 받은 인증 REPORT는 AUTH_FAILED로 표시한다.

### GAPD-7300

SNMP 지원이 확인되지 않았으므로 기존 Ping을 유지한다. 실제 공유기에 SNMP 요청을 보내지 않았다. 사용자가 관리 페이지에서 SNMP 또는 읽기 전용 관리 기능의 존재, 버전, 권한 설정을 확인할 수는 있지만 메뉴나 지원 여부를 단정하지 않는다. 설정을 자동으로 변경하지 않으며 PC 카운터를 공유기 WAN 데이터로 대체하지 않는다.

## 로컬 실행과 프로필 예제

일반 실행은 기존 방식대로 PostgreSQL → 백엔드 → 프론트엔드 순서다. 이전 8080 서버를 종료한 뒤 최신 소스로 실행한다. 서버를 중복 실행하지 않는다.

```powershell
cd D:\NetWatch\backend
.\gradlew.bat bootRun
```

SNMP 지원 장비가 있을 때만 [설정 예제](../../backend/snmp.example.yaml)를 복사한다. 복사한 `snmp-local.yaml`/`.yml`은 backend `.gitignore`에 포함했다. 기본 실행은 예제를 자동으로 읽지 않는다.

```powershell
cd D:\NetWatch\backend
if (-not (Test-Path -LiteralPath .\snmp-local.yaml)) {
    Copy-Item .\snmp.example.yaml .\snmp-local.yaml
}
# NETWATCH_SNMP_DEVICE_ID, NETWATCH_SNMP_EXPECTED_IP,
# NETWATCH_SNMP_SECURITY_NAME을 확인한 값으로 지정한다.
# 인증 비밀번호를 명령 기록에 평문으로 입력하지 않는다.
$snmpAuthInput = Read-Host 'SNMP 인증 비밀번호' -AsSecureString
$snmpPrivInput = Read-Host 'SNMP 암호화 비밀번호' -AsSecureString
$env:NETWATCH_SNMP_AUTH_PASSWORD = [Net.NetworkCredential]::new('', $snmpAuthInput).Password
$env:NETWATCH_SNMP_PRIV_PASSWORD = [Net.NetworkCredential]::new('', $snmpPrivInput).Password
.\gradlew.bat bootRun --args="--spring.config.additional-location=file:./snmp-local.yaml"
```

자격 증명은 백엔드 프로세스의 환경 변수나 별도 로컬 설정에 둔다. 프론트엔드 `VITE_*` 변수에 넣지 않는다. 프로필에는 authPriv용 SHA-256/AES-128 조합만 지원한다. 다른 암호 알고리즘은 향후 검증 후 확장한다. DHCP로 IP가 변경되면 장비와 서버 프로필을 검토하고 네트워크 승인을 다시 받는다.

## API와 UI 상태

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| GET | `/api/traffic/latest` | 활성 장비의 인터페이스별 최근 실측 최대 512건 |
| GET | `/api/devices/{id}/traffic?minutes=15` | 1~1440분 이력, 최근 최대 2000건 |
| GET | `/api/devices/{id}/snmp` | 비밀값을 제외한 준비·승인·수집 상태 |
| POST | `/api/devices/{id}/snmp/enable` | approved, profileId, expectedIp, fingerprint를 검증한 뒤 승인·연결 테스트 |
| POST | `/api/devices/{id}/snmp/test` | 유효한 승인이 있는 장비의 연결 재검사 |
| DELETE | `/api/devices/{id}/snmp` | 주기 수집 승인 해제. 기존 이력 보존 |

Frontend는 기존 소켓 하나를 사용한다. 트래픽 구독, REST 초기 조회·재연결 동기화, ID 중복 제거, 시각 정렬을 적용했다. 전체 표본은 4096개로 제한한다. 30초 넘게 갱신되지 않은 속도는 현재값에서 숨기고 그래프 공백은 연결하지 않는다. 작은 실측값은 소수점 세 자리까지 표시하고 0.001Mbps 미만을 0으로 반올림하지 않는다. SNMP 상태는 DB 버전으로 역순 조회 응답을 막는다.

## 검증

- Backend: 최종 **123개** JUnit 테스트. 기존 Ping·진단·Discovery 회귀, 카운터 계산·초기화·공백, OS 파싱, DB 저장, 실제 STOMP `/topic/traffic` 수신, SNMP 승인·범위·오류 분리 포함. 승인 후 수집 모드를 바꾼 장비도 요청을 차단한다.
- SNMP: 테스트 전용 loopback Agent에서 실제 v3 SHA-256/AES-128 authPriv 조회와 잘못된 인증 정보의 실패를 확인했다. 실제 관리 장비나 GAPD-7300에서 SNMP를 검증한 것은 아니다.
- Frontend: 최종 **47개** 단위 테스트, 타입 검사·Vite 빌드·ESLint. 실제 staged 트리를 사용했다.
- Chrome Mock 4개 흐름: Dashboard/상세 트래픽, 기존 소켓 프레임 반영·중복/역순, 승인·인증 실패/Ping 분리·중지, 공백·API 오류·390px 반응형. 실제 장비에 테스트 요청을 보내지 않는다.
- Mock 브라우저는 실제 장비의 트래픽 프레임을 제외해 Fixture와 실측 데이터가 섞이지 않도록 했다. Mock 값은 브라우저 테스트에만 존재하며 운영 DB에 저장하지 않는다.
- Chrome 실제 조회 3개 흐름: LOCAL_OS WebSocket 수신과 Dashboard 차트, 공유기 SNMP 미설정·트래픽 미측정 구분, 실제 PC 상세·모바일. JavaScript 예외 0건이며 승인·장비 변경 요청을 하지 않았다.
- 실제 Windows Ethernet에서 OS 카운터와 PostgreSQL 저장을 확인했다. 첫 성공 구간은 약 13.66초 간격이며 RX 약 0.036Mbps, TX 약 0.049Mbps였다. 누적 바이트 차이/실제 시간으로 계산한 값과 저장 속도가 일치했다. 이는 해당 시점의 실제 PC 트래픽이며 공유기 WAN 수치가 아니다.
- 실제 관제 Device ID·이름·IP·수집 모드·SNMP 플래그는 전후 동일했다. 공유기 SNMP는 NOT_CONFIGURED이며 실제 SNMP 요청은 0건이다. 검증 중 파싱 실패도 수집 오류 이력으로 보존했으며 삭제하지 않았다.
- 검증 서버를 최신 JAR로 재시작한 뒤 기존 PostgreSQL 트래픽 이력 ID가 유지되고 첫 새 표본이 BASELINE/null Mbps인 것을 확인했다. 실제 DHCP 변경·케이블 분리·공유기 중단·VPN 전환은 강제로 수행하지 않았다.

처음 Windows 실측에서 GUID가 중괄호를 포함한다는 점을 확인하여 정규화와 회귀 테스트를 추가했다. 수집 실패는 0 트래픽 대신 오류로 남겼다. 또한 미지원 OS 카운터를 decimal 0으로 바꾸던 경로, SNMP 인터페이스 상태 미지원의 오해, 작은 Mbps의 과도한 반올림을 보완했다.

Gradle와 테스트 JVM을 함께 실행할 때 Windows commit 메모리 부족으로 테스트 프로세스가 종료됐다. staged 소스의 컴파일·bootJar는 Gradle로 수행하고 동일 런타임 클래스패스의 JUnit Launcher를 단일 JVM으로 실행하여 전체 테스트를 검증했다. 이 결과를 `gradlew test` 전체 성공으로 바꿔 보고하지 않는다. 로컬에서 메모리가 충분하면 기본 `.\gradlew.bat test bootJar`로 재실행할 수 있다.

## 주요 파일과 후속 범위

- Backend `traffic/`: OS Reader, 속도 계산기, 추가 Entity/Repository, 저장·커밋 후 발행, 조회 API, 수집 스케줄러.
- Backend `snmp/`: 서버 프로필, 승인 Entity/Repository, 범위 검증 Service, SNMP4J Reader, 상태·승인 API.
- Frontend `TrafficProvider`, `TrafficContext`, `trafficApi`, `utils/traffic`: 기존 소켓 이벤트 연결, 공유 상태, 초기 이력, 런타임 검증과 메모리 제한.
- `TrafficPanel`, `SnmpPanel`, `LiveMetricChart`: 실측 개요·기존 차트 재사용·프로토콜 상태·승인 UI. Dashboard·Detail·Topology Inspector에서 사용한다.
- 기존 사용자 `DashboardPage.tsx` 함수 분리 변경을 보존하고, 패널 import·삽입 두 줄만 별도 stage하여 검증했다.

후속 범위는 실제 SNMP 지원 장비 검증, 제조사별 CPU/메모리 MIB, 더 큰 인터페이스 테이블의 페이지 조회, 대규모 주기 수집, 장기 보관 정책, IPv6 지원이다. 이번에는 장비 설정 변경·SET·스캔·원격 배포·GitHub push·merge를 수행하지 않았다.

검증용 18081 백엔드와 5186 preview는 종료했다. 기존 8080/5173 서버는 변경하지 않았으므로 최신 기능을 사용하려면 이전 8080 서버를 종료하고 최신 코드로 다시 실행해야 한다.

## 기능 커밋

| 해시 | 메시지 | 검증 |
| --- | --- | --- |
| `4f69579` | `feat: Windows 인터페이스 실측 트래픽 수집과 이력 및 실시간 전송 추가` | staged Backend 107개·bootJar |
| `f03ee00` | `feat: 승인 기반 SNMPv3 읽기 전용 상세 관제 추가` | staged JUnit 단일 JVM 118개·bootJar, loopback Agent |
| `d40d736` | `feat: 실측 트래픽 차트와 SNMP 상세 관제 화면 연동` | staged Frontend 46개·빌드·린트·Chrome Mock 4개 |
| `19f119e` | `fix: Windows 트래픽 파싱과 수집 오류 및 표시 정확성 보완` | staged JUnit 123개·Frontend 47개·bootJar·빌드·린트·Chrome Mock 4개/실환경 3개·실측/DB/재시작 |

문서·설정 예제 커밋은 Git 이력에서 확인할 수 있다. 각 코드 커밋은 staged 파일과 스냅샷 일치 여부를 확인했고, 기존 사용자 변경·비밀 설정·다른 작업은 포함하지 않았다.

참고: [Microsoft Get-NetAdapterStatistics](https://learn.microsoft.com/en-us/powershell/module/netadapter/get-netadapterstatistics), [SNMP4J Snmp API](https://agentpp.com/doc/snmp4j/org.snmp4j/org/snmp4j/Snmp.html), [IF-MIB RFC 2863](https://www.rfc-editor.org/rfc/rfc2863.html).

로컬 재검증:

```powershell
cd D:\NetWatch\backend
.\gradlew.bat test bootJar
cd D:\NetWatch\frontend
npm.cmd test
npm.cmd run build
npm.cmd run lint
# 최신 백엔드/프론트엔드 실행 후, 장비 요청은 Mock
npm.cmd run test:browser -- --traffic
# 로컬 PC 관제가 등록된 실제 환경의 조회 전용 검사
npm.cmd run test:browser -- --traffic-live
```

## 최초 구현 변경 파일 목록

<details>
<summary>전체 변경 파일</summary>

- `backend/.gitignore`
- `backend/build.gradle`
- `backend/snmp.example.yaml`
- `backend/src/main/java/com/netwatch/backend/device/Device.java`
- `backend/src/main/java/com/netwatch/backend/discovery/DiscoveryRouteGuard.java`
- `backend/src/main/java/com/netwatch/backend/snmp/Snmp4jReader.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpController.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpEnrollment.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpModels.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpProperties.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpReader.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpRepository.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpService.java`
- `backend/src/main/java/com/netwatch/backend/snmp/SnmpStore.java`
- `backend/src/main/java/com/netwatch/backend/traffic/LocalTrafficReader.java`
- `backend/src/main/java/com/netwatch/backend/traffic/LocalTrafficService.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficController.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficMetric.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficModels.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficProperties.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficRateCalculator.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficRepository.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficScheduler.java`
- `backend/src/main/java/com/netwatch/backend/traffic/TrafficStore.java`
- `backend/src/main/java/com/netwatch/backend/traffic/WindowsTrafficReader.java`
- `backend/src/test/java/com/netwatch/backend/snmp/SnmpAgentTest.java`
- `backend/src/test/java/com/netwatch/backend/snmp/SnmpIntegrationTest.java`
- `backend/src/test/java/com/netwatch/backend/traffic/TrafficIntegrationTest.java`
- `backend/src/test/java/com/netwatch/backend/traffic/TrafficRateTest.java`
- `backend/src/test/java/com/netwatch/backend/traffic/WindowsTrafficParserTest.java`
- `backend/src/test/resources/application-test.yaml`
- `frontend/README.md`
- `frontend/docs/COMMIT_HISTORY.md`
- `frontend/docs/TRAFFIC_SNMP.md`
- `frontend/scripts/browser-smoke.mjs`
- `frontend/scripts/traffic-browser-checks.mjs`
- `frontend/src/App.tsx`
- `frontend/src/api/trafficApi.ts`
- `frontend/src/components/monitoring/LiveMetricChart.tsx`
- `frontend/src/components/monitoring/SnmpPanel.tsx`
- `frontend/src/components/monitoring/TrafficPanel.tsx`
- `frontend/src/components/monitoring/traffic.css`
- `frontend/src/components/topology/DeviceInspector.tsx`
- `frontend/src/context/MonitoringProvider.tsx`
- `frontend/src/context/TrafficContext.ts`
- `frontend/src/context/TrafficProvider.tsx`
- `frontend/src/hooks/useMonitoringSocket.ts`
- `frontend/src/pages/DashboardPage.tsx`
- `frontend/src/pages/DeviceDetailPage.tsx`
- `frontend/src/types/traffic.ts`
- `frontend/src/utils/traffic.ts`
- `frontend/tests/traffic.test.mjs`

</details>
