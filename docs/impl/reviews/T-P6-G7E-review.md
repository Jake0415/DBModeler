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
