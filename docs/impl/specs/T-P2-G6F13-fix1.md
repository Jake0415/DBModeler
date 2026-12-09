역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F13-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F13.md
작업: T-P2-G6F13 수정 1 — 같은 worktree · 브랜치(t-p2-g6f13 · Jake0415/t-p2-g6f13, 마지막 50201876)에서 이어서. main을 다시 받지 않는다. **도구 작업 — 수정 2회까지**(속도 규칙 2).
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정 — 01 ~ 04(높음) 고침 + 05(중간) 함께
| 지적 | 고치는 방향(리뷰 제안대로) |
|---|---|
| 01 approvals-3 · 4 현재 단계 | 상세 패널의 `aria-current="step"` 항목이 각각 ‘DA 승인’ · ‘최종 승인’인지 |
| 02 model-4 확정 신청 버튼 이름 | 모델 머리의 실제 확정 신청 버튼(목업 · confirmRules의 이름)을 찾고, **버튼이 있는지 먼저 단언**한 뒤 숨김/흐림 확인(0개로 통과하는 길 없앰) |
| 03 dictionary-2 도메인 폼 | 바구니 안 도메인 폼 고유 입력란(도메인 그룹 · 논리 타입 등)이 보이는지 |
| 04 dictionary-4 · standardize-2 · 3 | 사전 결과 표 안에서 검색 대상 있음 · 제외 대상 없음 / 표준 맞추기 결과 **모든 행**이 예외 판정인지 / 완료 문구는 가져오기 띠 요소 안에서 |
| 05 리스크 v2 재사용 | 다시 쓸 때 상태가 기대(검토 중)와 같을 때만 재사용, 아니면 새로 준비하거나 분명한 오류로 실패(조용히 다른 상태로 넘기지 않음) |
- 기대를 약하게 하지 않는다. 바뀐 단언은 화면 결함이면 실패로 남겨 보고(고치려고 단언을 느슨하게 하지 않음).

## 범위
- scripts/states-gen.mjs · scripts/test/states-gen.test.ts · e2e/states/*만.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run scripts/test/states-gen.test.ts` · e2e/states는 `npx tsc --noEmit --strict` 방식(처음과 같게)
- E2E: 여유 메모리 6GB 이상이면 `npx playwright test e2e/states/mockup-states.spec.ts -g "approvals-3|approvals-4|model-4|dictionary-2|dictionary-4|standardize-2|standardize-3" --workers=1`. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · 명령별 통과/실패/건너뜀 수 · 바뀐 단언으로 새로 드러난 화면 결함 · 커밋 해시.
