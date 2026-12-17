# T-P6-R05 수정 1 — 리뷰 1 높음 3 + D-182 E2E 기대값 2건 + 남은 가져오기 E2E

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.**
> 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: trace:test · test:record는 하지 않는다. **E2E는 여유 메모리 5GB 이상일 때만, 파일 몇 개씩 나눠서** 돌린다(16파일 한 번에 금지 — 지난번 메모리 부족으로 중단).

역할: 계약(docs/impl/roles/contract.md). 회차 **수정 1** · 모델 claude-opus-5-5 · medium.
- worktree t-p3-107, 브랜치 **Jake0415/t-p6-r05 그대로**(f36b72bd 위에 커밋).
- 지시서 docs/impl/specs/T-P6-R05.md, 결정 D-181 · D-182, 리뷰 전문 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/rr-r05.txt(아래에 요지).

## 고칠 것(막는 실패)
1. **[TP6R05-01] 높음 · packages/rules/src/ddl.ts:300** — 물리 타입 검사가 첫 괄호 앞 이름만 매핑과 대조한 뒤 `physTypeText`가 괄호 포함 원문 전체를 DDL에 넣는다 → 잘못된 괄호 · 뒤에 붙은 SQL 구문이 내려받는 DDL에 들어갈 수 있다. DBMS별로 타입 전체(이름 · 인수 개수 · 숫자 인수 · 허용 수식어)를 검증하고, **검증된 조각으로 다시 조립**해 출력한다. 정상 물리 타입 통과 + 잘못된 괄호 · 후행 문자열 · 세미콜론 · 주석 차단 시험(RED→GREEN).
2. **[TP6R05-02] 높음 · apps/api/test/integration/model-imports.test.ts:825** — 리버스 점검이 실제로 컬럼 물리명을 판정 함수에 넘기는지 단언이 없다. 같은 논리명 · 다른 물리명 DDL 입력으로 **업로드 응답의 `std_unmapped: comb`** 와 확정 문서의 `s` · `term`을 함께 확인(ddlReverseCheck에서 두 번째 인자를 빼면 실패해야 함 — RED 확인).
3. **[TP6R05-03] 높음 · G1 커버리지** — 바꾼 파일 줄 커버리지 80% 증거(통합 포함 측정 가능). std-est.ts · ddl-upload.service.ts · batch-protocol.ts 등 미달 파일은 빠진 허용 · 거부 · 경계 사례를 보강하고 파일별 수치를 보고.
4. **E2E 기대값(조정자 결정 — 쓰기 범위에 이 두 파일 추가)**: D-182로 판정이 바뀐 시험 2건 — `e2e/behaviors/model-g6b06.spec.ts:466` [BH-model-389](DTL_TXT ↔ 사전 …DTL_CN → comb) · `e2e/req-g6b16-b.spec.ts:259`(실제 경로 확인) [PH-R04](SAL_AMT ↔ 사전 SLRY_AMT → comb). **추적 태그 · 단언 강도 유지**: 시험 자료(사전 물리명이나 입력 물리명)를 맞춰 원래 확인하려던 동작(도메인 묶음 · #ag-dom-why 등)이 그대로 확인되게 하거나, 기대값을 D-182 판정(comb)으로 바꾸되 comb에서 보여야 할 화면 단언을 더한다. 어느 쪽인지 보고.
5. **남은 가져오기 E2E 실행**: req-g6b16-c · std-import-g6b14-a · std-import-g6b14-b · term-wizard · term-wizard-g6f5 · rbac/p4-bypass · s08-ddl-gate-b · s16-import-standardize · s18-first-standardize(F-1773 ⑨) · s27-common-edition + 위 2파일. 2 ~ 3파일씩, 통과 · 실패 · 건너뜀 수를 파일별로.

## 고치지 않는 것(followups로 감)
[TP6R05-04] 물리명 정규화 불일치(NFC) · [TP6R05-05] 옛 판정 맵 본문 호환 — 손대지 않는다.

## 범위(쓰기 허용)
R05 범위(packages/model-doc · domain · rules/src/ddl.ts · apps/api/src/model-imports · 해당 시험) + 위 E2E 2파일. 금지: 마이그레이션 · 목업 · docs/* · package.json · 다른 e2e 파일.

## 제출(G1 — 고친 범위만)
`npm run typecheck` · `npm run lint` · 바뀐 패키지 vitest(`VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/model-doc packages/domain apps/api/src/model-imports`) · 통합 model-imports.test.ts · 커버리지 수치 · E2E(5번). 끝나면 커밋하고 `worker_done`(고친 지적별 · 시험 수 · 남은 실패 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 높음 3.
