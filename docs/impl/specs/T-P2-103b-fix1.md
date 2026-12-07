역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 지시서 docs/impl/specs/T-P2-103b.md
작업: T-P2-103b 수정 1 — 리뷰 막는 지적 1건. worktree t-p2-103b(브랜치 Jake0415/t-p2-103b 위에 커밋)
모델 · effort: claude-opus-5-5 · medium
## 고칠 것
- [TP2103b-01] 높음 · apps/web/src/pages/dictionary/DictionaryPage.tsx:247 — 바깥 닫기가 mousedown에만 붙어 키보드로 바깥 버튼을 활성화하면 메뉴가 열린 채 남고, 포커스를 못 받는 곳을 마우스로 누르면 돌려준 포커스를 브라우저 기본 동작이 다시 풀 수 있다. 목업은 바깥 `click`으로 감지(docs/ux/mockups/dictionary.html:770). → 바깥 click에서 닫고, 바깥 컨트롤이 포커스를 받았으면 그대로 두고, 포커스가 본문 · 메뉴 안에 남았으면 [저장한 검색] 버튼으로 돌린다. 키보드로 바깥 컨트롤로 옮겨 가는 경우(focusout으로 메뉴 밖) 닫힘도 목업 동작과 맞춘다.
## 시험(RED → GREEN)
- 바깥 버튼 클릭(userEvent.click — 기본 포커스 전환 포함) → 닫힘 · 포커스는 그 버튼, 포커스 못 받는 제목 클릭 → 닫힘 · 포커스는 [저장한 검색] 버튼, 키보드(Tab/Enter)로 바깥 컨트롤 활성화 → 닫힘.
- dictionary vitest · npm run typecheck · npm run lint · `npx playwright test e2e/scenarios/s14-dict-view.spec.ts`.
## 보고
파일:줄 · 시험 이름 · RED/GREEN · 명령마다 통과 · 실패 · 건너뜀 수 · 커밋 해시. worker_done 전송.
