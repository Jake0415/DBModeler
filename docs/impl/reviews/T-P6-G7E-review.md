# T-P6-G7E 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-19) — 커밋 ba36c3da ~ 64808e8d

치명 0 · 높음 2 · 중간 3 · 낮음 0

**[TP6G7E-01] 높음 · [infra/neodb.sh:500](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:500)**  
문제. 기존 설치 홈이나 같은 Compose 프로젝트가 있으면 사전 검사에서 종료하므로 기존 설치는 `sync_roles`에 도달하지 못합니다. 새 설치도 릴리스를 게시한 뒤 DB 기동이나 역할 맞춤에 실패하면, 다음 `install`이 같은 검사에서 막힙니다.  
근거. T-P6-G7E §1의 기존 설치 반영 요구와 `cmd_install`의 게시·기동 순서.  
고칠 방법. 기존 설치에 적용할 경로와 실패한 설치를 이어서 실행할 조건을 마련하고, 역할 맞춤이 실패하면 전체 기동을 중단하는지 확인하세요. 기존 설치와 역할 맞춤 실패 후 재실행을 각각 시험하세요.

**[TP6G7E-02] 높음 · [apps/worker/src/ops/measure.ts:223](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/worker/src/ops/measure.ts:223)**  
문제. 새 매니페스트가 스키마 호환 범위를 설정하지만, 점검에 쓰는 `neodb_app`은 `drizzle.__drizzle_migrations`를 읽을 권한이 없습니다. 오류가 `null`로 처리되어 실제 스키마가 범위를 벗어나도 불일치를 감지하지 못하고, 서비스 버전이 모두 일치해도 결과가 ‘확인 안 됨’에 머뭅니다. 현재 매니페스트 시험은 스키마 수준을 숫자로 직접 넘겨 이 권한 문제를 놓칩니다.  
근거. 운영 자체점검 설계 §8.5와 [0002_db_roles.sql:52](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/packages/db/migrations/0002_db_roles.sql:52)의 마이그레이션 기록 접근 제한.  
고칠 방법. 마이그레이션 기록의 기존 권한을 유지하면서 점검 계정에는 적용 수준만 노출하세요. 운영과 같은 권한으로 일치와 불일치를 모두 검증하세요.

**[TP6G7E-03] 중간 · [infra/docker/api-entrypoint.sh:120](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/docker/api-entrypoint.sh:120)**  
문제. `OPS_DATABASE_URL`은 Compose 환경 설정에는 없지만, worker가 ERD 렌더링용 Chromium을 띄울 때 자식 프로세스로 전달됩니다. [erd-render.ts:20](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/worker/src/outputs/erd-render.ts:20)에서 `env`를 지정하지 않아 Playwright가 worker 환경을 상속합니다.  
고칠 방법. Chromium에 필요한 환경 변수만 전달하고 `OPS_DATABASE_URL`이 상속되지 않는지 시험하세요.

**[TP6G7E-04] 중간 · [scripts/nginx-upload-check.mjs:193](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/scripts/nginx-upload-check.mjs:193)**  
문제. 업로드 검사가 통과하면 `compose down`이 실패해도 종료 코드가 `0`입니다. 컨테이너와 네트워크가 남을 수 있고, 임시 Compose 파일까지 삭제되어 같은 설정으로 정리를 재시도하기 어렵습니다. 고정 프로젝트 이름을 쓰므로 동시 실행끼리 서로의 컨테이너를 내릴 수도 있습니다.  
고칠 방법. 실행마다 고유한 프로젝트 이름을 쓰고, 정리에 실패하면 종료 코드에 반영하세요. 재시도에 필요한 Compose 파일을 보존하고 해당 파일을 지정한 정리 명령을 출력하세요.

**[TP6G7E-05] 중간 · [infra/postgres/postgresql.conf:4](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/postgres/postgresql.conf:4)**  
문제. worker의 최대 50개와 기본 40개는 코드와 맞지만, 설정과 인프라 설계 §6.1은 collab에 10개를 잡습니다. collab은 [server.ts:90](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/worker/../collab/src/server.ts:90)에서 업무 풀 8개와 잠금 풀 8개를 별도로 열어 설정상 최대 16개입니다. 현재 시험은 worker 수치만 확인합니다.  
고칠 방법. collab의 두 풀을 포함해 서비스별 최대 연결 수와 운영 여유를 다시 계산하고, 설정 주석과 설계 문서를 맞추세요.

`24206a2d..64808e8d`의 네 커밋을 읽기 전용으로 검토했습니다. `git diff --check`와 nginx 검사 스크립트의 `node --check`는 통과했습니다. DB·Compose·실제 nginx 시험은 이번 리뷰에서 재실행하지 않았습니다.

치명 0 · 높음 2 · 중간 3 · 낮음 0
- 조정자 판정: 막는 실패 = 01 · 02(높음) → 수정 1(opus medium, 도구 · 운영 작업이라 수정 최대 2회). 03 ~ 05 → F-1938 ~ F-1940(중간).

## 재리뷰 1(gpt-6.2-sol medium, 2026-12-19) — 수정 1 커밋 02b58c19 · 324b2155

치명 0 · 높음 3 · 중간 1 · 낮음 0

**TP6G7E-01 미해결.** `sync-roles`는 설치된 판의 `DIGESTS`로 이미지를 확인하고 기존 비밀 파일의 내용을 보존합니다. 첫 역할 맞춤이 실패하면 전체 기동 전에 종료 1과 재실행 안내를 내며, `install`의 기존 설치 홈 거부도 유지합니다. 아래 세 경로는 수정이 필요합니다.

**TP6G7E-02 부분 해결.** `neodb_ops_worker` 연결로 `count(id)`를 읽고 호환 범위를 벗어나면 장애로 판정합니다. `10-roles.sql`의 추가 권한은 `drizzle`의 `USAGE`와 기록 테이블의 `id` 열 `SELECT`로 제한됩니다. 기록이 없으면 권한 부여를 건너뛰며, 권한 거부와 기타 읽기 오류는 연결 문자열이나 원본 오류 없이 구분합니다. 운영 연결이 없는 경우에는 점검 결과에 사유가 남지 않습니다.

**[TP6G7E-RR1-01] 높음 · 기존 설치에 역할 맞춤이 적용되지 않아도 성공으로 기록합니다.** G7E 이전 설치에서는 설치된 비밀 생성 도구와 Compose 설정에 운영 역할용 비밀 연결이 없고, 그 판의 PostgreSQL 이미지 안 SQL에도 운영 역할 로그인 설정이 없습니다. 새 `sync-roles`를 실행해도 해당 설치 산출물을 그대로 사용하므로, 서비스가 정상 기동하면 역할이 적용되지 않은 채 완료를 기록할 수 있습니다. 수정 지시서 1항에 맞춰 지원하는 기존 설치에서 현재 역할 설정을 적용하는 경로를 마련하고, 완료를 기록하기 전에 운영 역할의 로그인과 `id` 읽기 권한을 확인해야 합니다. [infra/neodb.sh:1006](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:1006) · [infra/neodb.sh:1029](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:1029)

**[TP6G7E-RR1-02] 높음 · TLS 준비 중 멈춘 설치를 이어서 끝낼 수 없습니다.** `install`은 게시를 마친 뒤 TLS 사본을 만들고 권한을 설정합니다. 그 사이에 중단되면 `install`은 기존 홈을 거부하고, `sync-roles`는 TLS 사본을 준비하지 않은 채 기동합니다. 수정 지시서 1항의 재개 경로에서 신뢰 경계를 통과한 TLS 원본으로 빠진 사본을 준비하고, 미완료된 소유권·권한 설정도 마칠 수 있어야 합니다. [infra/neodb.sh:724](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:724) · [infra/neodb.sh:1035](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:1035)

**[TP6G7E-RR1-03] 높음 · 마이그레이션 뒤 역할 맞춤이 실패해도 전체 서비스가 이미 떠 있습니다.** 수정 1은 전체 기동과 준비 확인 뒤 두 번째 역할 맞춤을 실행합니다. 이 단계가 실패하면 종료 1을 반환할 때 서비스는 이미 요청을 받을 수 있습니다. 수정 지시서 1항의 실패 조건을 지키려면 DB와 일회성 마이그레이션을 먼저 실행하고, 필요한 역할 맞춤을 모두 확인한 뒤 앱과 워커를 기동해야 합니다. [infra/neodb.sh:1018](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:1018)

**[TP6G7E-RR1-04] 중간 · 후속 · 운영 연결 없음이 버전 점검 결과에 표시되지 않습니다.** `runOpsCheck`는 운영 연결이 없으면 경고 로그만 남기고 측정 전에 종료합니다. 따라서 측정 함수에 추가한 ‘확인 안 됨’ 사유는 실제 정기 점검에서 쓰이지 않고 이전 버전 점검 결과가 남을 수 있습니다. 기존 DB 권한을 유지하면서 상태 조회에서 점검 중단과 연결 없음 사유를 표시하고, 정기 점검 진입점 기준으로 검증해야 합니다. [apps/worker/src/ops/ops-jobs.ts:85](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/worker/src/ops/ops-jobs.ts:85) · [apps/worker/src/ops/measure.ts:157](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/worker/src/ops/measure.ts:157)

`64808e8d..324b2155`를 정적 검토했고 `git diff --check`는 통과했습니다. 이번 재리뷰에서는 DB 통합 테스트와 실제 Docker 설치를 실행하지 않았습니다.

치명 0 · 높음 3 · 중간 1 · 낮음 0
- 조정자 판정(도구 · 운영 작업 마지막 회차 — 범위 축소): RR1-03 · RR1-01의 거짓 성공 기록 → 수정 2(opus medium). RR1-01의 옛 판 설치 올리기(판 올리기 명령 자체가 없음 — 별도 기능) → F-1950(높음 · [속도]), RR1-02 TLS 준비 중 멈춘 설치 이어 하기 → F-1951(높음 · [속도]), RR1-04 → F-1952(중간). 수정 2 뒤에도 막는 실패가 남으면 원인 점검 없이 조정자 결정(채택 · 범위 축소).

## 재리뷰 2(gpt-6.2-sol medium, 2026-12-19) — 수정 2 커밋 ~76641ee3

치명 0 · 높음 3 · 중간 0 · 낮음 0

**[TP6G7E-RR2-01] 높음 · 운영 역할의 실제 로그인이 실패해도 완료를 기록할 수 있습니다.** `check_ops_role`은 `postgres`로 접속해 `LOGIN` 속성, 검증값, `CONNECT` 권한을 비교한 뒤 `SET ROLE`로 `id`를 읽습니다. 운영 역할의 비밀번호가 만료된 경우에도 이 검사를 통과할 수 있습니다. 수정 2 지시서 §2에 맞춰 job-worker와 같은 자격 증명으로 TCP 인증을 수행하고, 그 연결에서 `id`를 읽은 뒤에만 앱 기동과 완료 기록을 허용해야 합니다. [infra/neodb.sh:1020](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:1020) · [PostgreSQL SET ROLE](https://www.postgresql.org/docs/18/sql-set-role.html) · [비밀번호 만료 필드](https://www.postgresql.org/docs/18/catalog-pg-authid.html)

**[TP6G7E-RR2-02] 높음 · 운영 역할 검증값이 PostgreSQL 서버 로그에 남을 수 있습니다.** `psql`이 `:'pw'`를 SQL 문자열 리터럴로 치환하므로 서버는 검증값이 포함된 문장을 받습니다. 운영 설정은 500ms 이상 걸린 문장의 SQL을 기록하며, 셸의 출력 리다이렉션은 서버 로그에 영향을 주지 않습니다. 비밀 없이 실제 인증을 확인하는 경로로 바꾸고, 검증값 비교를 유지한다면 바인드 파라미터를 사용하면서 해당 세션의 파라미터 로그도 차단해야 합니다. [infra/neodb.sh:1017](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:1017) · [infra/postgres/postgresql.conf:18](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/postgres/postgresql.conf:18) · [PostgreSQL 로그 설정](https://www.postgresql.org/docs/18/runtime-config-logging.html)

**[TP6G7E-RR2-03] 높음 · 전체 기동 단계에서 `db-migrate`가 다시 실행됩니다.** 서비스 목록을 생략한 마지막 `up -d`는 `db-migrate`도 기동 대상으로 삼습니다. Compose 5.1.0은 종료된 서비스 컨테이너를 다시 시작하므로 새 설치와 `sync-roles` 재실행 모두 운영 역할 확인 뒤에 두 번째 마이그레이션이 들어갑니다. 수정 2 지시서 §1에 맞춰 먼저 완료한 마이그레이션의 성공 상태를 재사용하고, 후속 기동에서는 남은 서비스의 의존 조건을 유지해야 합니다. [infra/neodb.sh:1059](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/infra/neodb.sh:1059) · [Compose 5.1.0 서비스 기동 구현](https://github.com/docker/compose/blob/v5.1.0/pkg/compose/convergence.go#L797-L847)

- **RR1-03 일부 해결.** DB 기동, 첫 마이그레이션, 역할 맞춤, 운영 역할 확인 중 실패하면 전체 기동 명령 전에 종료 1을 반환합니다. 첫 마이그레이션 호출은 `--no-deps`로 `db-migrate`만 선택하며 종료 시 중지 대상도 그 서비스로 한정됩니다. 전체 기동에서의 재실행은 RR2-03에 남아 있습니다. [Compose 서비스 선택 구현](https://github.com/docker/compose/blob/main/cmd/compose/up.go#L61-L77) · [Compose 종료 처리](https://github.com/docker/compose/blob/main/pkg/compose/up.go#L190-L209)
- **RR1-01 일부 해결.** `install`과 `sync-roles` 모두 운영 역할 확인이 실패하면 `history`에 완료를 남기지 않습니다. 실제 로그인 확인과 검증값의 서버 로그 노출은 RR2-01·02에 남아 있습니다.

`git diff --check`는 통과했습니다. Vitest는 21개 중 6개가 통과했고 15개는 샌드박스 권한 오류로 실패했습니다. Docker 데몬 연결도 거부되어 실제 설치와 재실행은 확인하지 못했습니다.

치명 0 · 높음 3 · 중간 0 · 낮음 0
- 조정자 판정(속도 규칙 2 — 운영 작업 수정 2회 끝): 수정 3 없이 채택 · 병합(D-201). RR2-01 → F-1954(높음 [속도]) · RR2-02 → F-1955(중간으로 낮춤) · RR2-03 → F-1956(중간으로 낮춤). G7 실제 설치 확인에서 본다.
