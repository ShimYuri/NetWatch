# 기능 단위 커밋 정리 · 2026-11-07

2026-11-10 Windows 실측 트래픽·SNMP 관제의 기능별 커밋과 검증 결과는 [트래픽·SNMP 개발 기록](TRAFFIC_SNMP.md#기능-커밋)에 정리했다.

2026-11-09 Network Discovery의 기능·버그 수정 커밋과 검증 결과는 [탐색 개발 기록](NETWORK_DISCOVERY.md#기능-커밋)에 정리했다. 아래 내용은 최초 기능 분리 작업의 이력이다.

기준 커밋은 `94e262d`이며 `feat/device-pages`에서 작업했다. 기존 변경을 검토하고 각 후보의 정확한 내용으로 격리 스냅샷을 만들어 검증했다. 운영 DB 접속 설정과 비밀번호는 검증 폴더에 복사하지 않았다.

## 구현·정책 커밋

| 해시 | 영어 메시지 | 변경 내용 | 해당 커밋의 검증 |
| --- | --- | --- | --- |
| `f27d142` | `docs: define feature-level commit workflow` | 프로젝트 전체 기능 단위 커밋 규칙 | 내용 검토와 공백 검사 |
| `d9e14b9` | `fix: handle unreachable Windows ping replies safely` | Windows Ping 도달 불가·시간 초과·명령 인자 검증 | 격리 스냅샷 테스트 9개 |
| `0589431` | `feat: configure monitoring thresholds and packet loss sampling` | 임계치 외부 설정·100회 손실 표본·상태 초기화 | 격리 스냅샷 테스트 14개 |
| `a5d4581` | `test: isolate backend tests from the local database` | H2 프로필·초기 장비 등록 제어·컨텍스트 테스트 | 격리 스냅샷 전체 테스트 15개 |
| `e4d6ad7` | `feat: add managed devices with simulated monitoring and alerts` | 승인받은 CRUD·시뮬레이션·Alert·WebSocket 연동 묶음 | 격리 스냅샷 전체 테스트 19개 |
| `0f071fa` | `feat: validate IPv4 device input` | 프론트엔드 IPv4 검증과 전용 테스트 | 테스트 1개·타입 검사·빌드 |
| `90a8f19` | `fix: validate monitoring messages and preserve recovered events` | 수신 메시지 검증·이벤트 복구 상태 보호·타입 | 테스트 6개·빌드·린트 |
| `c0aeebe` | `feat: add the realtime monitoring workspace` | 공용 관제 화면·장비 관리·실시간 동기화·반응형 UI | 테스트 6개·빌드·린트·Chrome 9개 항목 |

이 문서와 README·개발 기록·기존 스크린샷은 별도 `docs: document local monitoring setup and verification` 커밋에 포함한다. 문서 자체 커밋의 해시는 Git 이력에서 확인한다.

## 분리 원칙과 사용자 변경 보호

- 백엔드 CRUD·시뮬레이션·Alert는 동일 서비스와 DTO를 함께 바꿔 독립적으로 컴파일되지 않는다. 사용자에게 의존 관계를 보고하고, 연동 기능을 하나의 커밋으로 묶는 승인을 받은 뒤 커밋했다.
- `build.gradle`은 H2 테스트 의존성과 시연 실행기 hunk를 나눴다. `package.json`도 단위 테스트와 브라우저 테스트 실행 설정을 나눴다.
- 작업 전부터 있던 `DashboardPage.tsx`의 공용 함수 분리 변경은 커밋하지 않았다. 화면 커밋의 인덱스에는 기존 인라인 함수를 유지하고, 실제 작업 파일은 바이트 단위로 보존했다.
- 남은 Dashboard diff는 인라인 함수 제거, 공용 유틸리티 import, 이에 따라 불필요해지는 타입 import 정리이다. 별도 승인 전까지 미커밋 상태로 유지한다.
- 커밋 전 작업 상태, staged 경로, staged diff, 공백 오류, 민감정보 패턴, 후보와 인덱스의 동일성을 확인했다. 이후 변경 출처가 바뀌면 커밋을 중단하도록 검증했다.
- 테스트 수는 각 단계의 누적 스냅샷 기준이다. 합산한 테스트 수가 아니다. 마지막 코드 상태는 백엔드 19개, 프론트엔드 6개, Chrome 검증 9개 항목이 통과했다.
- 시연 DB는 H2 메모리 DB이며 기존 PostgreSQL 데이터는 이번 커밋 정리 작업에서 변경하지 않았다. 검증용 서버는 종료했다.
- `backend/src/main/resources/application.yaml`의 기존 로컬 비밀번호 설정은 신규 커밋에 포함하지 않았다. 기존 Git 이력에 이미 들어 있는 설정을 제거하거나 비밀번호를 변경한 작업은 아니다.
- push·merge·강제 Git 작업은 수행하지 않았다. 이후 작업은 루트 [AGENTS.md](../../AGENTS.md)를 따른다.

## 검증 범위

Windows Ping 응답 파싱, 외부 임계치 바인딩, 패킷 손실 창, 사용자 입력/메시지 검증, 이력 병합, CRUD와 논리 삭제, Alert 중복·복구, 실제 STOMP 수신, 사용자 화면 흐름을 검증했다.

실제 PostgreSQL 기동·제약조건 확장·신규 이벤트 종류의 롤백 저장 검증은 앞선 MVP 개발 기록에 있다. 이번 커밋 후보 검증에서는 운영 DB를 사용하지 않았다. 장기간 부하와 실제 SNMP 수집 검증은 포함하지 않는다.
