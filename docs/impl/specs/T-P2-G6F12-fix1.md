역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6F12.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12-review.md(main 체크아웃), 결정 D:/project/DBModeler/docs/impl/decisions/D-071-p2-g6-fix-waves.md(G6F12 행 — 처음 회차에서 스스로 정한 것은 채택됨), 설계 docs/arch/01-backend-architecture-v1.md §13.2.
작업: T-P2-G6F12 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f12, 마지막 0f9f969)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 높음 3건 채택(지적마다 실패하는 시험 먼저 → 고침)
- **01 `tables`(테이블 수)의 열람 기준**: 조각 model-work의 WorkAreaFields.tables 설명을 ‘호출자가 열람할 수 있는 모델 기준’으로 고친다 — 결재 중 제출 사본을 볼 수 없는 사용자(신청자 · 결재선 밖)에게는 마지막 확정본(없으면 0) 기준(설계 §13.2 — 집계에도 같은 열람 필터, 목업 system.html 115 `areaView` · app.js 1686). 조각 시험에 이 설명 · 기준이 적혀 있음을 고정하고, 완료 보고의 ‘G6F12b에 넘길 것’에 ‘같은 결재 중 영역을 신청자와 결재선 밖 조회자가 각각 조회’ 사례를 적는다. reviewStep · submittedAt은 그대로(단계 이름 · 시각만).
- **02 0017 제약의 NULL 빈틈**: `work_st`가 NULL이고 `work_rev = 1` · `work_start_at`에 값이 있는 행이 CHECK를 통과한다(둘째 갈래가 NULL). 둘째 갈래에 `work_st is not null`을 넣어 0017 SQL · schema-catalog.ts · 스냅숏을 함께 맞춘다(0017은 아직 main에 없으니 같은 파일을 고친다 — 새 마이그레이션 파일을 만들지 않는다. 이 worktree DB는 `-Reset`으로 다시 만든다). 통합 시험: 두 칸을 함께 넣은 행이 23514로 거절. 주석의 되돌리기 SQL도 맞는지 다시 확인.
- **03 workTouch가 보관 · 삭제를 보지 않음**: 목업 workTouch → workSet은 `m.off || m.del || 잠금`이면 기록하지 않는다(app.js 714 · 719, F3-01). workTouch가 보관 · 삭제 여부를 받아 canSetWork 판정을 재사용하게 한다(막히면 null). 시험 `[BH-model-534]`: 정상 첫 저장은 작업 중 기록, 보관 · 삭제 · 잠김은 null.
## 채택하지 않음(followups F-684 — 고치지 않는다)
- 04 응답 스키마가 판정 함수가 만들지 않는 조합 허용(todo 저장 기록 · 완료 칸 조합 · 잠금 코드와 reason 조합), 05 expectRev 안전 정수 상한 없음(중간), 06 403 예시 문구 ‘모델러만’(낮음).
## 검사(G1) — 고친 범위만
- `npm run typecheck` · `npm run lint` · `npm run api:check`
- `VITEST_MAX_FORKS=2 npx vitest run packages/db packages/domain packages/rules packages/api-client`
- 통합: 마이그레이션 관련 파일만(work-state · catalog · db-scripts · snapshots-upgrade · seed-test)
쓰기 범위: 처음과 같다(packages/domain · rules · db · api-client 의 작성 상태 파일). apps/* · 목업 · PERMS · 기존 조각 금지.
보고: 지적별 고친 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · G6F12b에 넘길 것 · 커밋 해시.
