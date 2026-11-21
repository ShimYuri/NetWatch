# NetWatch

Windows PC에서 개인 네트워크의 장비 상태, Ping 지연, 인터페이스 트래픽과 관측 이력을 확인하는 **Local-first 네트워크 관제 프로젝트**입니다. React 화면, Spring Boot 수집 서비스, PostgreSQL 저장소와 STOMP 실시간 갱신으로 구성합니다.

![실제 관제 화면: 식별정보 마스킹](docs/screenshots/portfolio/topology.png)

## 구현된 기능

| 기능 | 실제 동작과 범위 |
| --- | --- |
| Dashboard·장비 관제 | 공유기 ICMP 응답, PC 로컬 인터페이스, 지연·손실·수집 오류·데이터 노후화 구분 |
| 인터페이스 트래픽 | Windows OS 누적 RX/TX 카운터의 실제 시각 차분, 기본 10초 수집, 출처별 차트 |
| SNMP Manager | 승인한 사설 장비의 SNMPv3 authPriv 조회, sysDescr/uptime/IF-MIB, 64비트 트래픽. 실제 지원 장비 검증은 미완료 |
| Network Discovery | 수동 Neighbor 조회와 명시적 승인 기반 최대 /24 ICMP 탐색, 취소·범위·빈도 제한 |
| Connected Devices | 세션과 별도의 후보 누적 저장, 최초/마지막 관측·횟수·이력·이름·메모·후보 알림 |
| 자동 수동 관측 | 승인한 개인 LAN에서 기본 120초, 설정 30~900초, 서버 재시작 후 설정 유지 |
| Topology | 관제 등록 장비, 상태·상세 패널·드래그·키보드 선택. 연결선은 사용자 구성 관계 |
| Diagnostics | 실행 PC의 인터페이스·게이트웨이·설정된 외부 TCP·DNS 검사와 저장된 결과/원인 후보 |
| Alert·이벤트 | 연속 실패·지연·손실·수집 오류, 중복 방지, 복구 및 상태 변경 이력 |

**관측 목록은 공유기 전체 접속 명단이 아닙니다.** Ping 미응답은 Wi-Fi 연결 해제나 장비 고장의 확정이 아닙니다. PC 트래픽을 공유기 전체 WAN 트래픽으로 표시하지 않습니다. 실제 CPU/메모리 수집 및 알림 사용자 확인(acknowledgement)은 구현하지 않았습니다. CPU/메모리 임계값 시나리오는 격리된 test 프로필에만 있습니다.

## 기술 스택

- React 19, TypeScript 6, Vite 8, Recharts, React Flow, STOMP.js
- Java 21, Spring Boot 4.1.1, Spring Data JPA, Gradle Wrapper 9.7.1, SNMP4J
- 운영 PostgreSQL, 격리 자동화/데모 H2
- Windows PowerShell 읽기 전용 네트워크 조회, 제한된 Ping 및 TCP/DNS 검사

검증 환경: Windows, OpenJDK 21.0.12.1, Node.js 26.2.0/npm 11.13.0, PostgreSQL 17.11. 라이브러리의 정확한 해결 버전은 `package-lock.json`과 `backend/build.gradle`을 기준으로 합니다.

## 로컬 실행

Windows, Java 21, PostgreSQL 및 Node.js 22.18 이상이 필요합니다. `D:\NetWatch\backend`와 `D:\NetWatch\frontend`를 함께 사용합니다. 기존 DB를 생성 명령으로 덮어쓰거나 초기화하지 마세요.

백엔드 PowerShell:

```powershell
cd D:\NetWatch\backend
# 새 환경에서는 실제 값을 로컬 환경 변수로 제공합니다. 파일/Git에 비밀번호를 추가하지 않습니다.
$env:SPRING_DATASOURCE_URL = 'jdbc:postgresql://localhost:5432/netwatch'
$env:SPRING_DATASOURCE_USERNAME = '<로컬 DB 사용자>'
$env:SPRING_DATASOURCE_PASSWORD = '<로컬 DB 비밀번호>'
.\gradlew.bat bootRun
```

기본 API는 `http://127.0.0.1:8080`입니다. 최신 소스의 기본 수신 범위는 루프백입니다. 기존 서버가 실행 중이면 새 서버를 같은 포트에 중복 실행하지 마세요. DB/JPA는 기존 스키마의 비파괴 확장 구성을 유지하며, 변경 전 별도 백업을 권장합니다.

프론트엔드 PowerShell:

```powershell
cd D:\NetWatch\frontend
# 의존성이 아직 설치되지 않은 경우 한 번 실행
npm.cmd ci
npm.cmd run dev
```

`http://127.0.0.1:5173`에서 시작합니다. Vite는 `/api`·`/ws`를 백엔드로 프록시합니다. 별도 검증 서버를 사용할 때만 `$env:NETWATCH_API_TARGET`을 변경합니다. PowerShell에서 `npm.ps1` 실행 정책에 막히면 `npm.cmd`를 사용하며 시스템 실행 정책을 변경할 필요는 없습니다.

등록된 장비가 없다면 화면의 실제 로컬 네트워크 안내를 검토해 실행 PC/기본 게이트웨이를 등록합니다. IP는 DHCP로 바뀔 수 있어 영구 고정하지 않습니다. 자동 관측은 Connected Devices에서 현재 범위를 개인 LAN으로 확인한 뒤 켭니다. 능동 탐색은 별도의 범위 승인 후에만 실행합니다.

## 검증과 시연

```powershell
cd D:\NetWatch\frontend
npm.cmd test
npm.cmd run build
npm.cmd run lint

cd D:\NetWatch\backend
.\gradlew.bat test bootJar
```

2026-11-12 검증: 백엔드 **162개**, 프론트엔드 **63개**, 빌드·ESLint 통과. Chrome Mock/H2 **35개 흐름**, 실측 **16개 흐름**, 실제 서버 재시작/재연결 **2개 흐름**을 확인했습니다. 실측 환경에는 관제 장비 **2개**, 누적 후보 **3개**가 있었으며 실제 장애를 유발하지 않았습니다. 메모리가 제한된 Windows 검증 옵션과 실행 근거는 [테스트 보고서](docs/TEST_REPORT.md)에 구분합니다.

실제 장애 없이 알림을 시연하려면 운영 PostgreSQL이 아닌 기존 `backend`의 `demo` Gradle 태스크(test 프로필/H2)를 사용합니다. 일반 CRUD 브라우저 검증은 API와 UI 대상의 test 프로필을 확인한 뒤에만 데이터를 생성합니다. 구체적인 별도 포트 실행은 [5분 시연 가이드](docs/DEMO_GUIDE.md)를 따르세요.

## 프로젝트 구조

```text
D:\NetWatch
├─ backend/src/main/java/com/netwatch/backend
│  ├─ device, metric, monitoring, event
│  ├─ localnetwork, traffic, snmp
│  ├─ discovery, connected, diagnostics, websocket
│  └─ config
├─ backend/src/test                # H2·Mock·loopback SNMP Agent
└─ frontend
   ├─ src/pages, components       # 화면·차트·Topology
   ├─ src/context, hooks          # 공유 상태·단일 STOMP 연결
   ├─ src/api, types, utils       # REST·DTO·검증/병합
   ├─ tests, scripts              # 단위·Chrome 통합 검증
   └─ docs                       # 설계·검증·시연·공개용 마스킹 캡처
```

## 문서와 캡처

- [아키텍처와 데이터 흐름](docs/ARCHITECTURE.md)
- [PASS / FAIL / NOT_TESTED 보고서](docs/TEST_REPORT.md)
- [시연 실행·5분 순서·예상 질문](docs/DEMO_GUIDE.md)
- [포트폴리오 기술 설명과 기여 확인 원칙](docs/PORTFOLIO_NOTES.md)
- [캡처 목록·출처·SHA-256](docs/screenshots/portfolio/manifest.json)
- 이전 개발 기록: [실제 로컬 관제](docs/LIVE_LOCAL_NETWORK.md), [트래픽·SNMP](docs/TRAFFIC_SNMP.md), [Discovery](docs/NETWORK_DISCOVERY.md), [관측 이력](docs/DEVICE_OBSERVATION_HISTORY.md)

## 공개 전 확인할 제한과 보안

- **기존에 추적된 `backend/src/main/resources/application.yaml`에 로컬 DB 비밀번호가 남아 있습니다.** 이번 커밋에는 해당 파일이나 값을 포함하지 않았습니다. 저장소/과거 이력 또는 JAR를 공개하기 전에 환경 변수 이전, 자격 증명 교체 및 이력 검토가 필요합니다. 환경 변수 덮어쓰기만으로 Git 이력의 노출이 사라지지는 않습니다.
- 로그인/권한 및 외부 배포를 구현하지 않았습니다. 루프백 사용을 전제로 하며 인터넷에 포트를 공개하지 않습니다.
- 공개용 PNG는 표시된 IP·MAC·이름·인터페이스 식별자를 가렸습니다. 실제 API JSON·검증 로그·원본 캡처·DB 덤프는 공개 자료에 포함하지 않습니다.
- 실제 SNMP 지원 장비, 실제 DHCP/MAC 변경, 장기간 부하·보관 정책, 다중 백엔드 인스턴스는 미검증입니다. 후보 수동 병합/분리와 알림 확인 API는 없습니다.
- 후보 목록 1,000개/상세 100구간, 트래픽 조회 2,000개 등 표시 한계가 있습니다. Topology 관계는 브라우저 저장이며 물리 링크 자동 발견 기능이 아닙니다.

Git 작업은 [AGENTS.md](../AGENTS.md)를 따릅니다. 사용자 변경을 별도로 보존하고, 기능별 검증 후 한국어 설명의 Conventional Commits를 생성합니다. 원격 push와 merge는 별도 승인 대상입니다.
