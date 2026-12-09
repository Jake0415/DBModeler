역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F10-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F10-fix1.md, 결정 docs/impl/decisions/D-070-p2-g6b01-model-spec.md(1번), 목업 docs/ux/mockups/model.html 2863 부근 · ddl.html 334 부근(목업 = 사양)
작업: T-P2-G6F10 수정 2 — 같은 worktree · 브랜치(t-p2-g6f10 · Jake0415/t-p2-g6f10, 마지막 ab595ef2)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-01(높음) — 결재 완료 알림을 받은 탭은 옛 버전의 세션 잠금을 유지하고, [v<n+1> 작업 시작] 판정이 그 잠금을 그대로 써서 막힘(confirmRules.ts 199 · collab/session.ts 657) | **고친다** — 옛 버전의 편집 잠금(확정 · 결재 중)은 이 버튼을 막지 않는다. 막는 것은 권한(model.edit · 담당 범위) · 예시 화면 · 다음 버전이 이미 있음 등 D-070 1번 조건만. 시험: 확정 알림을 받아 잠긴 탭에서 버튼이 활성 · 호출 1회 |
| R1-02(높음) — 성공(201 · 200) 뒤 버전 목록만 다시 읽어, 화면이 영역 조회(areasGet) 캐시의 옛 버전으로 공동 편집 세션을 엶(ConfirmButton.tsx 64 · ModelPage.tsx 179) | **고친다** — 이동 전에 그 영역의 영역 조회 · 버전 정보를 무효화하거나 응답 버전으로 갱신해 새 버전 세션이 열리게. 시험: 성공 뒤 연 세션 버전 = 응답 버전(주소만이 아니라) |
| R1-03(높음) — 409 `stale`(다른 탭에서 더 새 버전)을 not_confirmed와 같은 실패로 처리해 옛 사본에 남음(confirmRules.ts 410 · 목업 model.html 2863) | **고친다** — `stale`이면 응답의 최신 버전을 연다(목업 이동 · 알림 문구 그대로). 시험: 409 stale → 최신 버전으로 이동 |
| R1-05(중간) — DDL 파일 이름이 지금 시스템 스키마, 목업은 본문과 같은 SCH(outputs.service.ts 150 · ddl.html 334) | **함께 고친다**(한 줄) — 파일 이름도 사본 스키마(`schema_name ?? 지금 스키마`). 통합 시험 기대 갱신 |
| R1-04(중간) — 사본 schema_name을 사전 검사 때 읽어, 고정 ~ 저장 사이 스키마 변경이 끼면 어긋남 | 넘김(F-746) |

## 범위
- apps/web의 pages/model-confirm/(confirmRules.ts · ConfirmButton.tsx) + 그 시험, 필요하면 영역 조회 무효화를 위한 쿼리 키 사용(ModelPage · session.ts는 고치지 않는다 — 판정 쪽에서 잠금을 보지 않게), apps/api/src/outputs/ 파일 이름 한 곳 + 시험. packages/* · apps/collab · e2e · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm apps/api/test/outputs` · 통합: 산출물(DDL) 파일
- 바꾼 파일 줄 커버리지 80% · RED → GREEN 증거(4건 각각). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
