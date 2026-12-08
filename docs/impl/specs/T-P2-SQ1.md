역할: scenario-qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선**: `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/scenario-qa.md, followups F-651 · F-655 행(docs/impl/followups.md), 목업 변경 기록(T-P2-UX1 — docs/ux/29-rbac-r2.md §9 · docs/ux/03-erd-editor.md 마지막 기록), docs/ux/15-rbac.md:25 · 29-rbac-r2.md:78
작업: T-P2-SQ1 시나리오 기대 고침 — S-06 ① · ④(F-651), S-05 ⑧(F-655)을 지금 목업 · 권한 문서대로 맞추고 다시 판정
난이도: L1
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 `t-p2-sq1`(main 기준 — UX1 목업 · 407g 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts` → `npm run e2e:db:reset -- --snapshot` 한 번. db:up · npm install 금지.

## 할 일
1. **S-06(e2e/scenarios/s06-confirm-lock.spec.ts) — F-651**: ① 역할 없는 tview에 `#ban-view` 띠를 기대하는 부분 — 목업 model.css 106 · model.html 2869 ~ 2872는 조회 역할에 띠가 없다(머리에서 한 번). 목업대로 고친다. ④ ‘v1는 …’ 문구 기대 — 목업 josa 출력과 같게(지금 목업 문구를 다시 확인).
2. **S-05(e2e/scenarios/s05-co-edit.spec.ts) — F-655**: ⑧ 툴팁은 PERMS 문구(‘모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다’ + ‘지금 역할: … / 없음’ — UX1 목업), 역할 없는 tview는 **편집 도구 숨김**(흐리게 아님)이 맞다.
3. 기대는 **목업 · 권한 문서에서** 뽑는다(구현에서 베끼지 않는다). 목업과 구현이 다르면 시험을 구현에 맞추지 말고 실패로 남겨 보고한다.
4. 고친 뒤 `s06` · `s05`를 돌리고, 결과가 통과면 끝. 실패가 남으면 원인(시험 · 구현 · 환경)과 재현을 보고(구현 결함은 고치지 않음).
쓰기 범위: `e2e/scenarios/s06-confirm-lock.spec.ts` · `e2e/scenarios/s05-co-edit.spec.ts`(필요하면 `support.ts`에 도우미 추가 — 기존 동작은 바꾸지 않음). 그 밖 금지.
권한 영향: 검사만 — PERMS · 권한표 수정 금지. tview(역할 없음) = 편집 도구 DOM 숨김 · 편집 API 403.

검사(G1, 명령마다 통과 · 실패 · 건너뜀 수):
- `npm run typecheck` · `npm run lint`
- `npx playwright test e2e/scenarios/s06-confirm-lock.spec.ts --workers=1` · `npx playwright test e2e/scenarios/s05-co-edit.spec.ts --workers=1`
- **trace:test · test:record 하지 않음.** 다른 E2E 파일 돌리지 않음. API_PORT가 4665 ~ 4669면 COLLAB 포트 문제를 보고.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
금지: apps/* · packages/* · docs/* · 목업 · scripts/* · e2e/rbac · e2e/behaviors · playwright.config.ts · 잠금 파일 · E2E에서 DB 직접 insert/update · main 병합/push. skip · fixme로 바꾸지 않는다.
보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · 바꾼 기대(전 → 후 · 목업 근거 줄) · 남은 실패와 원인 · 스스로 정한 것.
