# 트래픽·SNMP 구현 확인 및 승인 범위 보완

검증일: 2026-11-10 (한국 시간) · 브랜치: `feat/traffic-snmp-monitoring`

## 구현 상태와 이번 변경

요청 시점에 Windows 트래픽 수집과 SNMP 상세 관제가 이미 커밋되어 있었다. 기존 구현을 분석하고 회귀 테스트·실측·화면을 다시 검증한 뒤, SNMP 승인 범위의 누락을 보완했다. 전체 설계·API·설정 절차와 최초 구현 파일 목록은 [트래픽 및 SNMP 문서](TRAFFIC_SNMP.md)에 있다.

- Windows의 고정 PowerShell 스크립트가 실제 어댑터 통계를 JSON으로 읽는다. 기본 경로 인터페이스를 우선하며 GUID·연결 상태·VPN/가상 구분·누적 바이트·지원되는 패킷/오류/폐기 수를 보존한다. 임의 명령 실행 API는 없다.
- 실제 카운터 시각 차이로 bytes/s와 Mbps를 계산한다. 첫 측정·재연결·초기화·30초 초과 공백·오류에는 속도를 만들지 않는다. 로컬 PC 트래픽과 공유기 WAN 트래픽은 구분한다.
- `interface_traffic`와 `snmp_enrollments`를 사용하며 Ping 이력과 분리한다. 기존 DB를 초기화하지 않는다. 저장이 커밋된 후 기존 STOMP 연결의 `/topic/traffic`으로 전달한다.
- Dashboard·Device Detail은 인터페이스 선택, 누적량, 마지막 측정, 수집 상태, 5/15/60분 조회, RX/TX 차트를 제공한다. 기존 차트·다크 테마·토폴로지와 Ping·Diagnostics·Discovery를 유지한다.
- SNMP4J 기반 v3 SHA-256/AES-128 `authPriv`, sysDescr·sysUpTime·IF-MIB 인터페이스·상태·64비트 카운터를 지원한다. GET/GETBULK만 사용한다. v2c는 프로필의 별도 명시적 허용과 community가 모두 필요하다.
- SNMP 상태 `NOT_CONFIGURED`, `CONNECTED`, `TIMEOUT`, `AUTH_FAILED`, `UNSUPPORTED`, `STALE`를 구분한다. SNMP 실패가 Ping 장애로 전환되지 않는다. 자격 증명은 응답·WebSocket·승인 DB에 포함하지 않는다.

이번 보완은 다음 두 기능 커밋으로 분리했다.

1. 서버에서 승인 당시 IP·프로필과 현재 장비 정보를 함께 확인한다. 장비와 서버 프로필 IP를 동시에 바꾸더라도 이전 승인을 재사용하지 않는다. 수집 도중 모드·승인·기본/대상 경로가 바뀌면 다음 요청을 차단하고, 마지막 응답 후에도 승인 상태를 확인한다. 저장 단계도 변경된 수집 모드를 거부한다.
2. 화면의 동의를 장비 ID·대상 IP·프로필·프로토콜·네트워크에 연결한다. 같은 LAN에서 IP나 프로필만 바뀌어도 다시 동의해야 한다. 대상 IP를 표시하며, 실행 응답과 주기 조회가 역순으로 도착해도 최신 버전을 보존한다.

## 이번 변경 파일

| 파일 | 변경 |
| --- | --- |
| `backend/src/main/java/com/netwatch/backend/snmp/SnmpService.java` | 승인 대상 대조와 요청 전후 검증 |
| `backend/src/main/java/com/netwatch/backend/snmp/SnmpStore.java` | 저장 직전 수집 모드 확인 |
| `backend/src/test/java/com/netwatch/backend/snmp/SnmpIntegrationTest.java` | 승인 후 IP/프로필 변경·수집 중 모드/VPN 전환 회귀 테스트 4개 |
| `frontend/src/components/monitoring/SnmpPanel.tsx` | 대상 IP 표시·동의 범위·역순 실행 응답 처리 |
| `frontend/src/utils/snmp.ts` | 동의 식별자와 상태 병합 |
| `frontend/tests/snmp.test.mjs` | 동의 범위와 역순 상태 단위 테스트 2개 |
| `frontend/scripts/traffic-browser-checks.mjs` | 같은 LAN에서 대상 IP/프로필 변경 후 재동의 검증 |
| `frontend/docs/TRAFFIC_SNMP_REVIEW.md` | 이번 검증·커밋·제한 기록 |
| `frontend/docs/TRAFFIC_SNMP.md` | 초기 검증 결과와 이번 재검증 구분·문서 제목 수정 |

## 실제 Windows와 PostgreSQL 검증

읽기 전용으로 활성 이더넷(인덱스 12, 물리 인터페이스)과 기본 경로 `192.168.219.1`을 확인했다. 연결되지 않은 터널·가상 어댑터도 별도로 확인했다. 실제 `Get-NetAdapterStatistics`의 송수신 바이트와 패킷 카운터가 조회됐다.

최신 staged JAR를 임시 포트 18081에서 PostgreSQL에 연결했다. `ddl-auto=validate`, SQL 초기화 비활성으로 기존 스키마를 검증했고, Ping·SNMP 스케줄링을 꺼 실제 OS 트래픽만 추가 저장했다. 장비 등록/수정·SNMP 승인 API는 호출하지 않았다. Mock 표본은 운영 DB에 넣지 않았다.

2026-11-10 14:11:18 확인 결과:

| 항목 | 이전 표본 | 다음 표본 |
| --- | --- | --- |
| 저장 ID | 404 | 409 |
| 카운터 시각 (한국 시간) | 14:10:55.783413 | 14:11:09.135688 |
| 누적 RX 바이트 | 777,719,282 | 777,910,623 |
| 누적 TX 바이트 | 73,188,171 | 73,703,385 |
| RX Mbps | — | 약 0.114642 |
| TX Mbps | — | 약 0.308690 |

경과 시간 약 13.352초로 재계산한 값과 저장 속도가 일치했다. 이는 그 시점의 **NetWatch 실행 PC 이더넷 트래픽**이며 공유기 WAN 수치가 아니다. 스케줄 대기 10초에 OS 조회 시간이 더해진 실제 간격을 사용한다. 서버 기동 직후 첫 새 표본(ID 374)은 `BASELINE`, 속도 null이었다.

실제 등록된 장비 2개의 ID·이름·IP·수집 모드·로컬 바인딩·SNMP 플래그가 검증 전후 동일했다. 과거 수집 오류 이력(ID 13)도 남아 있었다. 공유기의 SNMP는 `NOT_CONFIGURED`, 승인/프로필 준비 false였고 트래픽 이력은 0건이었다.

별도 ICMP 1회 확인에서도 `192.168.219.1`이 1ms 미만, 손실 0/1로 응답했다. 이 확인은 SNMP 지원을 의미하지 않는다.

## 테스트 결과

| 구분 | 환경과 결과 |
| --- | --- |
| 승인 회귀 테스트 | 추가한 4개가 수정 전 실패, 수정 후 SNMP 통합 13개 통과 |
| Backend 전체 | 실제 staged 트리를 별도 디렉터리로 추출해 Gradle `test bootJar` 성공. JUnit 127개, 실패/오류 0개 |
| DB·WebSocket | 격리된 H2에서 저장·조회·커밋 후 STOMP 전달 검증. 실제 PostgreSQL에서 OS 표본 저장·기존 이력 보존 확인 |
| SNMPv3 | 전체 테스트에 포함된 loopback 전용 Agent에서 SHA-256/AES-128 authPriv·Counter64·잘못된 인증 정보 실패 검증. 실제 공유기 SNMP 검증 아님 |
| Frontend 전체 | 실제 staged 스냅샷에서 단위 테스트 49개, TypeScript/Vite 빌드, ESLint 통과 |
| Chrome Mock | Dashboard, 중복/역순 소켓, 승인 대상 변경 후 재동의, 인증 실패/Ping 분리, 중지, 공백, API 오류, 390px 화면 등 4개 흐름 통과 |
| Chrome 실환경 | 실제 LOCAL_OS 소켓·Dashboard 차트, 공유기 미설정/트래픽 없음 구분, PC 상세·390px·단일 WebSocket 등 3개 흐름 통과 |
| 회귀 | 기존 Ping·진단·Discovery·토폴로지 테스트 포함. 두 Chrome 실행 모두 JavaScript 예외 0건 |

검증 명령:

```powershell
cd D:\NetWatch\backend
.\gradlew.bat --no-daemon --max-workers=1 '-Dorg.gradle.jvmargs=-Xmx256m' test bootJar
cd D:\NetWatch\frontend
npm.cmd test
npm.cmd run build
npm.cmd run lint
# 검증용 frontend/API 대상 실행 후
npm.cmd run test:browser -- --traffic
npm.cmd run test:browser -- --traffic-live
```

이번 검증에서는 Gradle 기본 테스트 작업이 정상 완료됐다. 과거 문서의 단일 JVM 우회 실행은 초기 구현 당시 기록이다. 부분 커밋의 성공을 전체 작업 트리 결과로 대신하지 않았다.

## SNMP 제한과 GAPD-7300

GAPD-7300의 SNMP 지원은 여전히 확인되지 않았다. 이번 검증 중 실제 SNMP 요청은 보내지 않았다. 기존 Ping 관제를 유지하며 PC 트래픽을 공유기 값으로 대체하지 않는다. 관리 페이지에서는 사용자가 SNMP 메뉴·지원 버전·읽기 권한의 존재만 확인할 수 있으며, 특정 메뉴가 있다고 가정하거나 설정을 자동 변경하지 않는다.

실제 SNMP 지원 관리 장비가 준비되면 서버의 외부 프로필을 지정한 후 장비 상세에서 대상 IP와 현재 LAN을 확인하고 명시적으로 승인해야 한다. CPU·메모리는 제조사 MIB를 검증하지 않았으므로 미수집이다. 32비트 카운터는 보존하지만 다중 오버플로를 확정할 수 없어 속도는 미지원이다. 인터페이스는 프로필당 최대 16개, 스케줄은 회차당 최대 8개 장비이며 IPv4 직접 연결 사설 LAN으로 제한한다. 이력 응답은 최대 2,000개, 브라우저 공유 이력은 최대 4,096개여서 다수 인터페이스의 긴 기간은 일부만 표시될 수 있다.

실제 케이블 분리·DHCP 변경·VPN 전환·장비 재부팅·운영 SNMP 인증은 강제로 수행하지 않았다. 해당 오류 처리는 격리된 테스트에서 검증했다. 이 항목과 제조사별 MIB, 장기 보관/대규모 이력 조회는 실제 장비에서 추가 확인할 범위다.

## Git와 사용자 변경

| 해시 | 메시지 | 포함 변경과 검증 |
| --- | --- | --- |
| `46ac8e0` | `fix: SNMP 승인 대상 변경과 수집 중 경로 전환 차단` | 백엔드 3개 파일, staged JUnit 127개·bootJar 통과 |
| `292671b` | `fix: SNMP 대상별 수집 동의와 최신 상태 응답 보호` | 프론트엔드 4개 파일, staged 단위 49개·빌드·린트·Chrome Mock 4개/실환경 3개 통과 |

문서 커밋의 해시는 Git 이력에서 확인한다. 문서 변경은 내용 검토와 `git diff --check`로 검증한다. 최초 기능 커밋은 `4f69579`, `f03ee00`, `d40d736`, `19f119e`이며 [이전 기록](TRAFFIC_SNMP.md#기능-커밋)을 유지했다.

작업 시작 시 존재한 `DashboardPage.tsx`의 이벤트 병합 함수 분리 변경은 수정·stage·커밋·되돌리기 없이 그대로 보존했다. push와 merge는 수행하지 않았다. 임시 18081/5186 검증 서버는 소유 프로세스 확인 후 종료했다. 일상 사용은 최신 소스로 기존 백엔드와 프론트엔드를 실행한다.
