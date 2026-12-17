# T-P6-701 리뷰

## 리뷰 1(gpt-6.2-sol medium, main...764fd83c) — 높음 2 → 수정 1

치명 0 · 높음 2 · 중간 2 · 낮음 0

**[TP6701-01] 높음 · `infra/compose.prod.yml:266` · 정상 종료한 `worker-install` 때문에 오프라인 설치가 시간 초과됩니다.**  
새 서비스는 큐를 설치한 뒤 종료 코드 0으로 끝납니다. `infra/neodb.sh:689`의 준비 완료 판정은 `db-migrate`만 예외로 두고 나머지 서비스에 `running healthy`를 요구합니다. 따라서 컨테이너가 모두 의도대로 동작해도 설치 명령은 실패합니다.  
**근거** 인프라 설계 §14 I-05, 시험 계획 §3-3 T13.  
**고칠 방향** `neodb.sh` 담당 작업 T-P6-702에서 두 일회성 서비스의 성공 종료를 각각 확인하고, 종료 코드가 0이 아니면 즉시 실패하도록 연동합니다.

**[TP6701-02] 높음 · `scripts/prod-run-lib.mjs:595` · 기동 점검이 정상적인 새 구성을 실패로 판정합니다.**  
기동 점검은 실행 중인 컨테이너를 4개로 고정하고, 네트워크 구성원과 API 비밀 마운트도 이전 구성을 기대합니다(`:666`, `:728`). WebSocket 검사 역시 collab 서비스가 없을 때의 `503`만 성공으로 처리합니다(`scripts/prod-edge-lib.mjs:257`). `prod-run` 시험의 모의 상태에는 새 서비스가 빠져 있어 이 회귀를 잡지 못합니다(`scripts/test/prod-run.test.ts:455`).  
**근거** T-P6-701 F-528, 인프라 설계 §5.1–5.2.  
**고칠 방향** 실행 서비스 6개와 일회성 서비스 2개의 기대 상태를 갱신합니다. 새 서비스의 상태·네트워크·비밀 마운트와 collab 연결을 확인하고, collab 중단 시의 `503`은 별도 케이스로 검증합니다.

**[TP6701-03] 중간 · `infra/nginx/nginx.conf:275` · 인쇄 전용 렌더 입력이 `HEAD`도 허용합니다.**  
nginx의 `limit_except GET`은 `HEAD`도 허용합니다. API의 Fastify는 GET 라우트에 HEAD를 자동 등록하므로, 유효한 일회 토큰이 HEAD 요청에서 소모될 수 있습니다. 현재 시험은 지시어 문자열만 확인합니다.  
**근거** T-P6-701의 GET 전용 요구, `apps/api/src/outputs/exports.controller.ts:78`. [nginx `limit_except`](https://nginx.org/en/docs/http/ngx_http_core_module.html#limit_except) · [Fastify `exposeHeadRoutes`](https://fastify.dev/docs/latest/Reference/Server/#exposeheadroutes)  
**고칠 방향** 렌더 입력에서 정확히 GET만 업스트림으로 전달하고, HEAD 차단 뒤 같은 토큰으로 GET이 성공하는지 검증합니다.

**[TP6701-04] 중간 · `infra/nginx/nginx.conf:248` · F-1054의 종료 근거가 부족합니다.**  
현재 접근 로그 형식은 쿼리와 Referer를 제외합니다. 인쇄 문서 주소에는 여전히 `?rt=`가 붙고, 응답의 `strict-origin-when-cross-origin` 정책은 React가 `no-referrer`를 적용하기 전에 시작되는 같은 출처의 리소스 요청에 전체 문서 주소를 Referer로 보낼 수 있습니다. 정적 로그 형식 시험은 이 동작을 확인하지 않습니다.  
**근거** `docs/impl/followups.md:1062`의 D-098은 worker·계약·화면을 함께 `#rt=`로 전환하도록 명시합니다.  
**고칠 방향** F-1054를 열린 상태로 두고, 범위를 조정해 fragment 전환 후 초기 리소스 요청의 Referer와 nginx 접근 로그를 확인합니다.

`main...764fd83c`의 `git diff --check`와 `docker compose config --services`는 통과했습니다. Compose에서 서비스 7개를 확인했습니다. 실제 이미지 빌드, 서비스 기동, Vitest 및 `release-bundle` 시험은 리뷰에서 실행하지 않았습니다. F-1153의 nginx 경유 SSE 동작도 실행 확인이 남아 있습니다.
- 조정자 판정: 01 · 02 → 수정 1(01은 neodb.sh가 701 범위 infra라 701에서 고침). 03 중간 → F-1760, 04 → F-1054 다시 열림.

## 재리뷰 1 (gpt-6.2-sol · medium, 764fd83c...b3f6fab0) — 통과

치명 0 · 높음 0 · 중간 1 · 낮음 0

**[TP6701-RR1-01] 중간 · 후속 · [scripts/prod-run-lib.mjs:635](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/scripts/prod-run-lib.mjs:635)**  
문제는 ④의 `pg_stat_activity` 판정이 API 두 컨테이너의 연결만 필수로 본다는 점입니다. `erd-collab`이나 `job-worker`의 연결이 결과에 없어도 ④가 통과하므로, 해당 서비스가 `neodb_app`으로 연결했는지 확인할 수 없습니다. 근거는 `T-P6-701-fix1.md`의 TP6701-02입니다.  
고칠 방향은 두 서비스에서 DB 질의를 유도한 뒤 각 컨테이너의 주소와 `neodb_app` 계정을 확인하고, 연결이 누락되면 실패하는 가짜 실행기 시험을 추가하는 것입니다.

- **TP6701-01 해결.** 두 일회성 서비스의 성공 종료 수를 기대 개수와 대조하고, 비정상 종료와 `dead`를 즉시 실패 처리합니다. 실행 서비스의 `running healthy` 판정도 유지합니다.
- **TP6701-02.** 실행 6개와 일회성 2개를 검사하고, 내부망 구성원과 앱 비밀 마운트를 Compose 설정에서 계산합니다. ⑩은 101 응답, 중단, 503 응답, 재기동 후 `healthy`를 각각 판정합니다. DB 계정 확인에는 위 후속 지적이 남습니다.

`764fd83c...b3f6fab0`의 `git diff --check`와 변경된 JavaScript 두 파일의 구문 검사가 통과했습니다. ⑩ 가짜 응답 시험은 32개 통과했습니다. 준비 판정과 기동 점검 단위 시험은 샌드박스의 프로세스 및 임시 폴더 제한으로 실행을 완료하지 못했습니다. 초기 시험 필터에 포함된 Docker 호출도 프로세스 시작 전에 차단됐습니다. 이미지 빌드와 `release-bundle`은 실행하지 않았으며 파일은 수정하지 않았습니다.
- 조정자 판정: 막는 지적 없음 → 병합. 중간 1 → F-1765(702). 실제 이미지로 collab 101 · 503 실물 확인은 G6.
