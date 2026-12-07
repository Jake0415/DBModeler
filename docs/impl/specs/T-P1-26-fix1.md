역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, AGENTS.md, docs/ux/01-design-guide.md, docs/impl/decisions/D-027-p1-g6-reassign.md
작업: T-P1-26 수정 1 — 리뷰(Sol medium) 높음 2 고치기
난이도: L2
모델 · effort: Opus 5.5(claude-opus-5-5) · medium   회차: 수정 1
worktree: 기존 t-p1-26 그대로. 원 지시서: docs/impl/specs/T-P1-26.md(범위 · 금지 · 자체 검사 · 보고 형식 그대로)

할 일:
- TP126-01: 토스트 아이콘 색 선택자가 정보 · 오류 토스트까지 바꿨다. **기준은 목업**(docs/ux/mockups/assets/app.js 토스트 · 3722줄 부근과 목업 CSS)이다 — 목업에서 정보 · 오류 · 경고 토스트 아이콘 색을 확인해, 목업과 같으면 그대로 두고 근거(줄)를 보고, 다르면 성공 아이콘에만 var(--success)를 적용하고 나머지는 원래 색으로 되돌린다. 어느 쪽이든 종류별 색 회귀 시험(성공 · 정보 · 경고 · 오류)을 둔다.
- TP126-02: 추적 ID를 describe가 아니라 각 it 제목에 붙인다(`[BH-login-002] …` 형식, _common.md §2-1).
- 자체 검사: 원 지시서대로(vitest는 --exclude scripts/test/release-bundle.test.ts). 완료 보고: 지적별 처리 · 시험 결과 · 커밋 해시.

## 리뷰 결과 원문(r126)
치명 0 · 높음 2 · 중간 0 · 낮음 0

**[TP126-01] 높음 · [pages.css]**  
문제 — 공통 선택자가 정보와 오류 토스트 아이콘에도 적용되어 기존 흰색을 각각 `var(--fg-3)`와 `var(--danger)`로 바꿉니다. 새 테스트도 이 변경을 기대합니다.  
근거 — T-P1-26 3항과 리뷰 지시 3항은 성공 외 토스트의 기존 색을 유지하도록 요구합니다.  
제안 — 성공 아이콘에만 `var(--success)`를 적용하고 정보·오류 아이콘의 기존 색을 회귀 테스트로 확인합니다.

**[TP126-02] 높음 · [build-info.test.ts]**  
문제 — BH-login-002, BH-error-001, SC-00, UIR-09가 모두 `describe` 제목에만 있어 개별 테스트에 추적 ID가 연결되지 않습니다.  
근거 — `docs/impl/00-orchestration-plan.md` §15와 `docs/impl/roles/_common.md` §2-1은 개별 `it` 또는 `test` 제목에 ID를 요구합니다.  
제안 — 해당 ID를 각 `it` 또는 `it.each` 제목에 직접 붙입니다.

지정 범위의 변경 7개를 정적으로 검토했습니다. 판 정보 꼬리의 형식·위치·스타일과 공통 기관명 사용은 목업과 일치합니다. Git 호출이 실패하면 `dev`를 사용하며, 번들에 주입되는 필드에서 홈 경로나 비밀 값 참조를 발견하지 않았습니다. 테스트와 빌드는 실행하지 않았습니다.

Orca `worker_done` 전송은 샌드박스의 `runtime_access_denied (EPERM)`으로 전달되지 않았습니다.
