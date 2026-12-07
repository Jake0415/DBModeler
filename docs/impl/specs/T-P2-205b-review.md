역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-205b.md(특히 ‘조정자 결정(2026-12-08)’ 절)
작업: T-P2-205b 리뷰 — 범위 `cf368b3...f997650`(worktree t-p2-205, 브랜치 Jake0415/t-p2-205)
모델 · effort: gpt-6.2-sol · medium
## 중점
- SC-16 /dict-history 화면(apps/web/src/pages/dict-history/*)이 목업 docs/ux/mockups/dict-history.html + assets/app.js 동작과 맞는지: 검색(150ms · Esc) · 종류 칩(act) · 기간(7 · 30 기본 · pub · all) · 건수 줄 · 칩 지우기와 포커스 · 주소 q · a · per · ?unpub=1 · 빈 상태(018) · 글자 출력(022 — dangerouslySetInnerHTML 없음).
- P3 항목(001 ~ 009 · 021) 숨김이 조정자 결정대로 아무 역할에게도 그려지지 않는지, 권한(누가 이 화면을 여는지 · 403 · 숨김)이 packages/rules PERMS와 맞는지.
- 어댑터 fromDetailHistory(F-367): 상세 history → 보기 모델 칸 대응이 맞는지, 모르는 op 처리.
- F-363(OrgTab 오류 표시) · F-382(RequestPanel 필수 입력 오류가 칸 규칙 문구를 가리지 않음) 수정이 기존 동작을 깨지 않는지.
- 400 VALIDATION_FORMAT 문구 처리(쪽 상한 안내 / 일반 실패)가 맞는지.
- E2E e2e/behaviors/dict-history.spec.ts · e2e/fixtures/dict-changes-data.ts: 실제 API 경로로 데이터를 만드는지(DB 직접 넣기 금지) · 정리 규칙.
- 범위: apps/web · e2e 2 파일.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2205b-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
