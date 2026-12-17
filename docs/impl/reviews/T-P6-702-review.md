# T-P6-702 리뷰

## 리뷰 1 (2026-12-17 17:38, gpt-6.2-sol medium) — 높음 5 · 중간 2

치명 0 · 높음 5 · 중간 2 · 낮음 0

T-P6-702 1차 리뷰 · `44ee4a4f...c2d0edc4`

**[TP6702-01] 높음 · [infra/neodb.sh:331](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/neodb.sh:331) · 신뢰 경계 캐시가 검사하지 않은 경로를 통과시킬 수 있음**  
문제 · 경로에 `|`가 허용되는데 캐시도 `|`로 경로를 구분합니다. 이미 통과한 경로 안의 문자열이 다른 절대 경로의 캐시 항목으로 인식되면, 그 경로의 소유자와 쓰기 권한 검사를 건너뜁니다. F-337과 INSTALL.md §3의 신뢰 경계 조건을 위반합니다.  
고칠 방향 · 경로에 들어올 수 없는 구분자를 쓰거나 경로를 인코딩해 정확히 일치하는 항목만 재사용합니다. 구분자가 포함된 경로가 다른 경로의 검사를 생략시키지 않는 회귀 시험을 추가합니다.

**[TP6702-02] 높음 · [infra/release/UPGRADE.md:29](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/release/UPGRADE.md:29) · 대기 중인 옛 작업을 새 worker가 다시 집어감**  
문제 · 30분이 지나면 작업 이름을 기록하고 사용자에게 재요청을 안내한 뒤 넘어가도록 되어 있습니다. 기존 볼륨의 `created`·`retry` 작업은 그대로 남아 새 worker가 옛 규칙 판의 작업을 실행할 수 있습니다. F-1181이 막으려는 동작입니다.  
고칠 방향 · 완료를 기다리거나, 재생성 가능한 작업만 지원되는 방식으로 취소한 뒤 worker 정지 후 남은 작업이 0인지 확인합니다. 처리할 수 없는 작업이 남으면 전환을 중단합니다.

**[TP6702-03] 높음 · [infra/release/UPGRADE.md:37](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/release/UPGRADE.md:37) · 백업 생성 명령이 비밀 파일의 접근을 제한하지 않음**  
문제 · §4의 `pg_dump` 리디렉션과 `tar -cf secrets-V1.tar`는 출력 파일 권한을 제한하지 않습니다. 접근 가능한 작업 폴더에서 `umask 022`로 실행하면 DB 덤프와 비밀 아카이브가 `0644`로 생성될 수 있습니다. 원본 비밀 파일의 `0400` 권한은 아카이브 자체를 보호하지 않습니다.  
고칠 방향 · root 전용 `0700` 백업 디렉터리에서 `umask 077`을 적용한 뒤 백업 파일을 생성하도록 명령을 수정합니다.

**[TP6702-04] 높음 · [infra/release/UPGRADE.md:57](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/release/UPGRADE.md:57) · 전환 실패 후 복원할 PostgreSQL이 내려간 상태임**  
문제 · §7은 `$DC2 down` 직후 `neodb_restore`를 생성하고 복원하라고 안내합니다. `down`이 PostgreSQL 컨테이너도 제거하므로 문서의 `docker exec` 방식으로는 복원을 시작할 수 없습니다. 인프라 설계 §14 I-05와 §17.2의 롤백 절차가 여기서 끊깁니다.  
고칠 방향 · 앱 서비스를 닫아 둔 채 호환되는 PostgreSQL만 기동하고 준비 상태를 확인합니다. 복원·행 수·권한 확인과 DB 이름 전환을 마친 뒤 옛 서비스를 엽니다.

**[TP6702-05] 높음 · [infra/release/INSTALL.md:118](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/release/INSTALL.md:118) · 비상 로그인 내부망 제한이 운영 기본값으로 적용되지 않음**  
문제 · F-1375의 내부망 제한을 설치 후 수동 설정에 맡겼습니다. 빈 목록은 모든 주소를 허용하며, 문서대로 `PUT`을 보내도 계약상 필수인 `If-Match`가 빠지면 `400`으로 거절됩니다.  
고칠 방향 · 운영 설치에서 기관 CIDR을 받아 SSO 전용 모드 전환 전에 제한을 적용하고 검증합니다. 수동 경로에는 `GET` 응답의 ETag를 `If-Match`로 보내고 저장 결과를 다시 읽어 확인하는 절차를 넣습니다. 제품의 빈 목록 의미를 유지하는 제안은 가능하지만, 점검표만으로는 F-1375를 닫기 어렵습니다. [인증 정책 API 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/auth/auth-sso-contract.ts:793)

**[TP6702-06] 중간 · [scripts/test/release-bundle-proc.ts:20](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/test/release-bundle-proc.ts:20) · 그룹 리더가 먼저 종료하면 자손 정리를 건너뜀**  
문제 · 비Windows에서 bash가 먼저 종료해도 자손이 파이프를 열어 두면 `close`가 오지 않아 정리 대상에 남습니다. `killTree`는 리더의 종료 코드만 보고 반환하므로 F-335가 요구하는 자손 정리가 이 경로에서 빠집니다.  
고칠 방향 · 리더 PID 종료와 소유한 프로세스 그룹의 종료를 구분하고, 리더가 먼저 끝나고 자손이 남는 경우를 시험합니다. F-336의 종료된 PID 보호는 유지합니다.

**[TP6702-07] 중간 · [scripts/test/prod-edge.test.ts:140](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/test/prod-edge.test.ts:140) · HEAD 차단 후 같은 토큰의 GET 성공 시험이 빠짐**  
문제 · nginx 변경은 8082의 렌더 입력 경로에만 적용되며 정적 검사는 이를 확인합니다. F-1760이 요구한 실제 HEAD `405` 응답과 뒤이은 동일 토큰 GET 성공은 검증하지 않습니다.  
고칠 방향 · nginx를 통과하는 요청에서 HEAD `405` 직후 같은 일회 토큰으로 GET이 성공하는지 확인합니다.

`compose-prod.test.ts` §7의 두 단언 변경은 약화가 아닙니다. 복원 세 건 모두의 오류 중단·단일 트랜잭션을 검사하고, 전환 후 덤프·복원·이름 변경 순서와 기존 DB 보존을 확인합니다. F-1765는 운영 Compose 포트와 실제 DB를 조회하는 상태 확인 경로가 일치하며, 정적 검토에서 정상 기동을 거짓 실패로 판정하는 경로는 확인되지 않았습니다.

**검증 환경** · `git diff --check` 통과. 지정된 짧은 시험 5개는 스레드 방식에서 121개 통과, 환경 오류로 23개 실패·253개 미실행이었습니다. `release-bundle-docs`와 `release-bundle-proc`는 별도 실행에서도 22개 모두 통과했습니다. Bash·dash 구문 검사는 Windows 권한 오류로 시작하지 못했습니다. 장시간 설치 묶음 시험과 전체 시험은 실행하지 않았으며, 파일은 수정하지 않았습니다.
- 판정(조정자): 높음 5 → 수정 1(opus medium, 도구 작업 수정 2회까지). TP6702-05는 D-184(기본값 유지 · 설치 절차 필수 단계 · 점검 경고 · G7 사람 확인). 중간 06 · 07 → F-1791 · F-1792.
