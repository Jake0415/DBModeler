역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-704.md · T-P2-704-fix1.md
작업: T-P2-704 리뷰 — 범위 `16dad0f...0ad6aaf`(worktree t-p2-704, 브랜치 Jake0415/t-p2-704). 역할 시나리오 QA L2(S-08 e2e/scenarios/s08-ddl-gate-b.spec.ts 새) + 넘겨받은 F-489(apps/web/src/pages/ddl/ddlRules.ts 내려받기 403 안내 snapshotDenied) · F-490 · F-491 · F-496(apps/web/test/outputsServer.ts 가짜 서버를 702 cursor · compliance · basis 실제 규칙에 맞춤) + 단위 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- E2E가 DB 직접 insert 없이 API · 화면으로만 데이터를 만드는지, restoreSeed · worker 재시작이 다른 시험을 깨지 않는지, 단언이 약하지 않은지(통과만 하는 시험 · 넓은 대기 · 숨은 skip).
- 권한 대조(tmod · tda · tview): 내려받기 버튼 DOM 유지 + 흐리게 + 이유, API 403 out.export / 409 CONFLICT_STATE / 403 FORBIDDEN_SCOPE가 rules · PERMS와 일치.
- F-489: snapshotDenied 판정이 detail.reason · detail.perm · FORBIDDEN_SCOPE를 맞게 나누는지(BH-039).
- F-490 · F-491 · F-496: 가짜 서버가 apps/api 702 실제 구현(cursor 형식 · limit · 정렬 · 400 조건 / complianceOf + 시스템 검사 정책 / basis.ts resolveBasis)과 같은지 — 실제 코드와 대조. 기존 시험 2건을 바꾼 것이 정당한지.
- 조정자 결정(지적하지 않음): ① 확정본 · 제출 사본 기준 사례(내려받기 200 · 사유 창 · 감사 행)는 602 병합 뒤 604 · 705로 미룸. ② BH-ddl-001 what 시스템 이름은 계약 없음(범위 밖 존재 숨김) → 사례 4는 ‘공급망 DDL’ 또는 ‘DDL’ 허용 + 관찰, followups F-502. ③ F-488 문구는 보고만(UX 확인 몫).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2704-). 보고는 60줄 이내로. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
