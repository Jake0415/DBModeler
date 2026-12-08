역할: 계약 담당 — 먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md(있으면), 작업 지시서 docs/impl/specs/T-P2-602a.md
작업: T-P2-602a 수정 1 — worktree t-p2-602a(브랜치 Jake0415/t-p2-602a, 이미 4커밋 deaa487...43f51be). 모델 claude-opus-5-5 · medium.
리뷰(gpt-6.2-sol medium) 결과: 치명 0 · 높음 1 · 중간 3. 막는 실패는 아래 01 하나만 고친다.

## [TP2602a-01] 높음 — packages/rules/src/std-judge.ts:90 근처
- 문제: 열린 신청(req)을 이름 + 추가 여부만으로 찾는다. 속성명과 같은 이름의 `entity-term` 추가 신청이 있으면, 단어 조합이 가능한 미연결 속성이 `T-WAIT/req`로 판정되어 확정 신청 재검사에서 `attrStd` 막음이 빠진다.
- 근거: 02-flows §5.6.1, 백엔드 설계 §13.1 · §13.3. 사전 조회는 이미 속성 `term`과 엔터티 `entity-term`을 구분한다.
- 고칠 것: 열린 신청 조회에도 행의 항목 종류(속성 행 → term, 엔터티 행 → entity-term)를 적용한다.
- 시험(RED 먼저): 같은 이름의 entity-term 신청만 열려 있을 때 속성 행이 req로 풀리지 않고 attrStd 막음이 남는지, 반대로 엔터티 행도 term 신청에 풀리지 않는지, 같은 종류 신청이면 기존대로 req인지.

## 고치지 않는 것(조정자가 followups로 넘김 — 처리 시점 602a2)
- 02 P-RULE 분기 gone 누락(F-483) · 03 collab RPC 파서 경곗값(F-484) · 04 422 detail ↔ ModelCheckBlockedDetail 연결(F-485). 손대지 않는다.

## 시험(G1 수정 회차 — 실패했던 시험 + 고친 범위만)
- `VITEST_MAX_FORKS=2 npx vitest run packages/rules` · `npm run lint` · `npm run typecheck`(worktree F-397로 실패하면 그 사실만 보고 — 조정자가 main G4에서 확인).
- trace:test · test:record · npm install 금지. 커밋 메시지: 기존 형식 + "수정 1 · opus medium · 리뷰 sol medium 높음 1".
보고(worker_done): 커밋 해시 · 바꾼 파일 · RED→GREEN 증거 · 명령별 통과/실패/건너뜀 수.
