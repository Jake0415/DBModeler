역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-406c.md, 수정 3 지시서 docs/impl/specs/T-P2-406c-fix3.md, docs/impl/specs/T-P2-406-fix2.md 8줄(TP2406R1-03 — 도메인 조회 실패 시 속성 보존)
작업: T-P2-406c 수정 4 — worktree t-p2-406c(브랜치 Jake0415/t-p2-406c, 마지막 edfaffa)에서 이어서. 아래 재리뷰 3(sol high, 범위 05be26c...edfaffa)의 새 회귀 TP2406c-R3-01(높음) 하나만 고친다.
모델 · effort: claude-opus-5-5 · high (수정 4 — 새 작업자)
## 조정자 판정 · 원인 점검(수정 3 뒤)
- 사양 · 계약 충돌은 아님. 쓰기 멈춤 중 속성 입력 대기열의 상태(응답 대기 · 성공 · 실패)를 경로마다 따로 다뤄 빠짐이 생긴다. **도메인 조회 상태를 세 가지(대기 · 성공 · 실패)로 한곳에 기록**하고, 대기열 fallback · 멈춤 해제 반영 · 영역 이동 반영이 모두 그 한곳을 보게 한다.
- 막는 실패: TP2406c-R3-01 — 조회 **실패** 뒤 멈춤 상태에서 다른 영역을 열면 쓰지 않고(이름 · 물리명 · 타입 · 길이 · 소수 모두 보존) 실패를 안내한다(TP2406R1-03과 같은 동작). 응답 대기 · 성공 경로(R1-01 고친 동작)는 그대로.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 대기 · 성공 · 실패 세 상태 × 같은 영역 멈춤 해제 / 다른 영역 이동 조합을 시험으로 덮는다.
- 수정은 5회까지 — 이번이 4회째. 다음 재리뷰는 이번에 고친 항목만 본다.
## 검사(수정 회차 — 고친 범위만)
- npm run typecheck(F-397 환경 오류는 구분) · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-page.test.ts apps/web/test/model-rel-page.test.ts apps/web/test/model-rel-units.test.ts
- trace:test · test:record 금지. 커밋 메시지에 ‘수정 4 · opus high · TP2406c-R3-01’.
- 파일은 Write/Edit 도구로, 셸 명령은 cd · heredoc 없이 한 줄로.
보고: 고침/반론 · 바꾼 파일 · 명령별 통과/실패/건너뜀 · RED→GREEN 증거.

## 재리뷰 3 원문
치명 0 · 높음 1 · 중간 0 · 낮음 0

**TP2406c-R1-01 고침.** 시스템 전체 보기에서 다른 영역을 열면 이전 문서를 닫기 전에 확정한 속성을 반영합니다. 도메인 조회가 성공했으면 받은 타입·길이·소수점을 쓰고, 응답 대기 중이면 해당 값을 비워 반영한 뒤 안내합니다. 잠김·권한 회수·동시 편집도 다시 검사합니다. [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/ModelPage.tsx:647)

**[TP2406c-R3-01] 높음 · 신규 회귀.** 도메인 조회가 **실패한 뒤** 쓰기 멈춤 상태에서 다른 영역을 열면, `fallback`이 실패를 응답 대기와 동일하게 처리합니다. 기존 속성을 편집한 경우 이름과 물리명을 바꾸고 타입·길이·소수점을 비웁니다. [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/ModelPage.tsx:655)  
근거는 조회 실패 시 속성을 보존하도록 정한 TP2406R1-03입니다. 실패 상태를 따로 기록해 종료 처리에서 쓰기를 건너뛰고 실패를 안내해야 합니다. [T-P2-406-fix2.md](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/docs/impl/specs/T-P2-406-fix2.md:8)

`git diff --check`는 통과했습니다. 시험은 소스만 검토했습니다.