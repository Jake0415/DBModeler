역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-103d.md, 결정 docs/impl/decisions/D-037-p2-dict-e2e-perf-triage.md
작업: T-P2-103d 리뷰 — 커밋 43dbe16(worktree t-p2-103d, 브랜치 Jake0415/t-p2-103d). 변경 보기: `git show 43dbe16`. 작업자가 E2E 결과에 따라 고친 커밋을 더할 수 있다 — 43dbe16만 본다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 창 가상화(apps/web/src/pages/dictionary/virtual.ts · DictionaryPage.tsx): 보이는 행 + 여유분만 DOM, 위아래 여유 칸(vpad)으로 전체 높이 유지, 행 높이 측정(못 재면 36px) · 밀도(--row) 변화 · 창 크기 변화 때 다시 계산.
- 지켜야 할 동작: 이어 받기(빈 검색 cursor · 검색어 page, 200건씩 — 감시 행 맨 끝) · ↓ ↑ Home End · 검색칸 ↓ · Enter(창 밖 행이면 스크롤해 그린 뒤 포커스) · ?sel 항목 보이게 스크롤 · 체크 칸 · 일괄 막대(204) · 선택 상태가 행이 DOM에서 빠졌다 돌아와도 유지되는지.
- 접근성: aria-rowcount(전체+1) · aria-rowindex, 포커스가 DOM에서 사라지는 행에 있을 때 처리(포커스 잃음 방지), 화면 낭독기 행 번호.
- 시험: 기존 단언을 loadedRows()로 바꾼 것이 원래 보호하던 것을 잃지 않는지(dict-page · dict-request-fix1 · fix2), 새 dict-virtual 시험.
- 범위: apps/web. E2E는 작업자가 시험 계정 문제로 다시 도는 중(리뷰 대상 아님).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2103d-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
