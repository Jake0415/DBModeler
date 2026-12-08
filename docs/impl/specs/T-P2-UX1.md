역할: ux
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/ux.md(목업 수정 · 변경 기록 · 동작 목록 규칙), docs/ux/01-design-guide.md §11(문구), docs/impl/trace/behaviors/_schema.md, 결정 docs/impl/decisions/D-061-p2-604-hidden-doc-wording.md, followups F-541 · F-615 · F-639 행(docs/impl/followups.md)
작업: T-P2-UX1 목업 정리 — 구현 · 권한 문서와 어긋난 목업 문구 · 상태 3건을 맞춘다
난이도: L1
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 `t-p2-ux1`(main 기준). 서버 · DB는 쓰지 않는다(필요하면 목업 HTML을 브라우저로 열어 확인만). db:up · npm install 금지.

## 할 일
1. **F-615 (D-061 ①)** 볼 수 없는 결재 문서: `docs/ux/mockups/approvals.html` 상세(692줄 부근)와 `model.html` `?snap=` 열람 제한 문구를 **문서 이름 · 상태(결재 중 · 반려 · 회수)를 쓰지 않는 공통 문구**(‘없거나 볼 수 없는 문서’ 뜻)로 바꾼다. 지금 구현 문구(apps/web에서 ‘찾을 수 없음’ · ‘열 수 없음’ 검색 — 읽기만)와 가능한 한 같게. 동작 목록 BH-approvals-040 · BH-model-007 기대 문구를 함께 고친다.
2. **F-639** 되돌리기 동기화 중 흐리게 이유: 구현은 ‘동기화 중이라 되돌릴 수 없습니다’를 보인다(T-P2-406r3). 목업 `model.html` cpCompare(2533줄 부근) · `assets/app.js` 되돌리기 흐리게 이유 목록에 이 상태 · 문구를 넣는다(디자인 가이드 §11 문구 규칙에 맞게 다듬어도 됨 — 다듬으면 보고에 구현이 따라 바꿀 문구를 적는다). 해당 BH(되돌리기 흐리게 + 이유, 예 BH-model-523 근처)에 반영.
3. **F-541 (넓힘)** 조회 전용 툴팁 · 역할 없는 사용자: PERMS `model.edit` = 모델러 · 업무 담당자(packages/rules/src/perms.ts — 읽기만). `model.html` 2873 · 2874줄 부근 툴팁 ‘모델러 역할만’을 PERMS 문구(‘모델러 · 업무 담당자’ + 지금 역할)로 고치고, **역할이 없는 사용자는 편집 도구를 숨긴다**(docs/ux/15-rbac.md:25 · 29-rbac-r2.md:78)는 상태가 목업에 맞게 보이도록 한다. BH-model-037 등 관련 BH 반영.
- 각 변경마다 `docs/ux/` 해당 문서에 변경 기록(무엇 · 왜 · 영향 화면 · 근거 F/D)을 남긴다.
- 화면 동작 자체(권한 · 흐름)는 바꾸지 않는다 — 문구 · 표시 상태만. 이 범위를 넘어야 하면 고치지 말고 보고.

권한 영향: 권한표(PERMS) 변경 없음 — 목업을 PERMS · rbac 문서에 맞춤.
검사: `node -e` 등으로 고친 behaviors JSON이 파싱되는지 · `_schema.md` 규칙(번호 · exempt)을 지켰는지. 목업 HTML을 열어 바꾼 곳이 보이는지(텍스트 확인 위주). `npm run lint`가 docs를 보지 않으면 생략하고 그렇게 적는다. trace:test · test:record 하지 않음.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
쓰기 범위: `docs/ux/mockups/*` · `docs/ux/*.md` · `docs/impl/trace/behaviors/approvals.json` · `docs/impl/trace/behaviors/model.json`(바꾼 BH만). 그 밖 금지(apps · packages · e2e · 잠금 파일).
보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 항목별 변경 전 → 후 문구(목업 줄) · 바꾼 BH id · 구현이 따라 바꿔야 할 문구(있으면) · 기준 스크린샷 · trace:extract 다시 만들어야 할 화면 · 스스로 정한 것.
