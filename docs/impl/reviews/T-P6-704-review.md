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

## 재리뷰 1(Sol medium, 2026-12-18) — 51c04627

치명 0 · 높음 2 · 중간 0 · 낮음 1

**이전 지적 TP6704-01 — 고침.** `/`와 SPA 경로가 `location = /index.html`을 거쳐 준비 상태를 확인합니다. 두 API에 연결할 수 없을 때 503 점검 HTML을 반환하고, 복구 후 새로고침하면 원래 화면이 열리는 것을 작업자 nginx 기록에서 확인했습니다.

- **[TP6704-RR1-01] 높음 · `infra/nginx/nginx.conf:178`**  
  한 API의 `/readyz`가 503을 반환하면 다른 API가 200을 반환할 수 있어도 문서 요청에 점검 페이지가 표시됩니다. nginx의 기본 재시도 조건은 연결 오류와 타임아웃입니다. 작업자 기록의 한 대 중지 시험은 연결 실패 시 전환을 확인했고, 운영 설계 §8.3은 한쪽이 준비되지 않았을 때 다른 쪽으로 전환하도록 요구합니다. 준비 확인 위치에 `proxy_next_upstream error timeout http_503`을 지정하고, 두 API가 각각 503과 200을 반환하는 경우 문서가 200으로 열리는지 확인하세요. [nginx 재시도 규칙](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_next_upstream)

- **[TP6704-RR1-02] 높음 · `infra/nginx/nginx.conf:165`**  
  문서 준비 확인이 `/api/`와 `/collab`의 IP별 요청 한도를 함께 소모합니다. 같은 출구 IP에서 화면 열기가 몰리면 정상 API·공동 편집 요청도 더 일찍 제한되고, 준비 확인이 받은 429는 문서의 503 점검 화면으로 바뀝니다. 문서용 한도를 별도 zone에 두고 `auth_request` 앞의 `/index.html` 위치에서 적용해, 한도 초과 시 429를 유지하세요. [nginx 요청 제한](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html#limit_req_zone), [nginx 하위 요청 상태 처리](https://nginx.org/en/docs/http/ngx_http_auth_request_module.html)

- **[TP6704-RR1-03] [참고] 낮음 · `infra/nginx/nginx.conf:158`**  
  `/index.html`에 자체 `error_page`를 추가하면서 서버 수준의 `413 = @too_large` 상속이 끊겼습니다. 본문 크기 한도를 넘겨 `/index.html`을 직접 호출하면 기존 JSON 대신 nginx 기본 413 HTML이 반환됩니다. 해당 위치에 `413 = @too_large`도 명시하세요. [nginx 오류 페이지 상속 규칙](https://nginx.org/en/docs/http/ngx_http_core_module.html#error_page)

`/api/`의 429·413 매핑과 `/collab`의 자체 장애 처리는 유지됩니다. 새 API 장애 응답은 `OPS_MAINTENANCE` 계약의 503 `SERVER_UNAVAILABLE` JSON, `detail.retryAfter: 30`, `Retry-After: 30`과 일치합니다. 준비 확인은 내부 경로로 제한되고, 정상 `index.html`의 캐시 정책과 보안 헤더도 유지됩니다. 8082는 인쇄 전용이며 렌더 입력 API를 별도로 호출하므로 이번 문서 점검 범위에서 제외한 판단이 타당합니다.

단위 시험은 `maintenance-page` 18건과 `prod-edge`의 nginx·인쇄 관련 64건이 통과했습니다. 기본 Vitest 프로세스 실행은 `EPERM`으로 차단되어 스레드 풀로 재실행했습니다. 실제 nginx와 복구 리허설은 작업자 기록을 검토했습니다.

### 판정(조정자)
- TP6704-01 고침. RR1-01 · 02는 수정 1이 만든 회귀(높음) → 수정 2(도구 작업 마지막, docs/impl/specs/T-P6-704-fix2.md). RR1-03 낮음 → F-1891. 수정 1 리허설 통과(통과 20 · 실패 0 · 아직 없음 1).

## 재리뷰 2(Sol medium, 2026-12-18) — 6d7bcefa

치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP6704-RR2-01] 높음 · [infra/nginx/nginx.conf:176](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/infra/nginx/nginx.conf:176)**  
동시에 들어온 문서 요청이 서로 다른 API에서 첫 `/readyz` 응답으로 503을 받으면, 두 API가 모두 공유 upstream에서 기본 10초 동안 제외될 수 있습니다. 그 사이 DB가 복구되어 한 API가 요청을 처리할 수 있어도 `/api/`는 연결 대상이 없어 503을 반환합니다. DB를 사용하지 않는 `/api/healthz`도 같은 upstream을 사용해 영향을 받습니다. 운영 설계 §8.3은 한쪽이 실패하면 다른 쪽으로 전환하도록 요구합니다. 준비 확인 전용 upstream을 두고 해당 확인의 실패 기록을 `/api/`와 분리하세요. [운영 설계 §8.3](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/docs/arch/04-ops-self-check-plan.md:181) · [nginx 실패 판정과 제외 시간](https://nginx.org/en/docs/http/ngx_http_upstream_module.html#server)

**[TP6704-RR2-02] [참고] 중간 · [scripts/prod-lib.mjs:876](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/scripts/prod-lib.mjs:876)**  
`checkNginxConf`는 재시도 제한을 `1s`로 낮춰도 위반 0건을 반환합니다. 첫 API가 1초를 넘겨 503을 반환하면 정상인 두 번째 API를 시도할 수 없습니다. 메모리에서 설정값만 바꿔 검사 누락을 확인했습니다. 검사에 현재 설정인 `6s`를 요구하고 짧은 제한을 거부하는 단위 시험을 추가하세요. [nginx 재시도 시간 제한](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_next_upstream_timeout)

**이전 지적** · RR1-01 고침(첫 API의 503에서 두 번째 API로 재시도) · RR1-02 고침(문서 한도 분리 및 초과 시 429 JSON 반환).

**검증** · 관련 단위 시험 89건 통과, 58건 필터 제외. 첫 실행에 Docker 호출 시험이 포함됐으나 `EPERM`으로 차단되어 컨테이너는 시작되지 않았습니다. 실제 nginx 확인과 `release-bundle`은 G6 확인 항목입니다. 파일 변경은 없습니다.

### 판정(조정자)
- RR1-01 · 02 고침. RR2-01 높음은 수정 2가 만든 회귀지만 도구 작업 수정 2회 끝 → 속도 규칙 2로 채택(D-192) · F-1892 [속도] · 후속 T-P6-705. RR2-02 → F-1893. 실제 nginx 확인 · release-bundle은 G6.
