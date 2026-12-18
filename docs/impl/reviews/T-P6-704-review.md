# T-P6-704 리뷰 기록

## 리뷰 1(Sol medium, 2026-12-18) — 09a9ed5a

치명 0 · 높음 1 · 중간 0 · 낮음 0

**[TP6704-01] 높음 · [infra/nginx/nginx.conf:145](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/infra/nginx/nginx.conf:145)**

API가 내려간 상태에서 사용자가 NeoDB 화면을 처음 열거나 새로고침해도 nginx는 정적 `index.html`을 200으로 반환합니다. 이후 `/api/` 요청에서 발생한 nginx 오류에 점검 HTML이 붙어도, 브라우저는 그 응답을 화면으로 열지 않습니다. 공동 편집 연결 실패도 `/collab`의 자체 `error_page`가 처리하므로 점검 화면으로 이어지는 문서 요청 경로가 없습니다. 현재 단위 시험은 서버 블록에 `error_page`가 있는지 확인하지만, 장애 때 문서 요청이 그 처리로 들어가는지는 확인하지 않습니다. [BH-ops-status-034](/D:/project/DBModeler/docs/impl/trace/behaviors/ops-status.json:455) · [운영 설계 §8.3](/D:/project/DBModeler/docs/arch/04-ops-self-check-plan.md:188) · [nginx `error_page` 상속 규칙](https://nginx.org/en/docs/http/ngx_http_core_module.html#error_page)

문서 요청이 업스트림 장애 시 원래 오류 상태를 유지하며 점검 HTML을 받도록 연결하고, API의 JSON 응답과 공동 편집 재연결 동작을 보존하세요. 장애 중 문서 열기와 복구 후 **다시 시도**로 원래 화면이 열리는 경로를 시험에 포함하세요.

F-1872는 NUL 열거, `keyhex` 기록·복원 대조, 행 수 검증과 해시 실패 시 게시·정리 중단을 코드와 실패 주입 시험에서 확인했습니다. F-1873은 대조 0건이 `main`의 `todo`에서 `09a9ed5a`의 `fail`로 바뀐 것을 직접 확인했고, 기대 키 누락 시 두 복원 경로가 모두 실패하는 단위 시험도 통과했습니다. 점검 HTML의 목업 일치, 다시 시도, 다크 모드, CSP 해시, 보안 헤더와 이미지·묶음 포함 설정을 확인했습니다.

**검증:** 복원 판정·점검 페이지 26건과 nginx 정적 검사 50건 통과. 백업 셸 시험은 샌드박스의 프로세스 실행 및 임시 경로 권한 제한으로 재실행하지 못했습니다. Docker를 호출하는 기존 시험은 `EPERM`으로 차단되어 컨테이너가 실행되지 않았습니다. 파일 변경은 없습니다.

### 판정(조정자)
- TP6704-01 높음 → 막는 실패 → 수정 1(도구 작업 — 최대 2회). 구조: 문서 요청 location만 auth_request로 api /readyz 확인, 실패면 503 점검 페이지(docs/arch/04 §8.3). 앞 회차에 메모리 부족으로 못 돌린 리허설 1회를 이 회차에 함께.
