역할: contract(packages/rules 한 파일 허락) + qa
먼저 읽기: docs/impl/roles/_common.md, 원 지시서 docs/impl/specs/T-P3-G6F1.md, 리뷰 docs/impl/reviews/T-P3-G6F1-review.md, docs/ux/07-dict-excel-roundtrip.md §E2 · §E3, 결정 docs/impl/decisions/D-117-p3-perf-30k.md(보충 절)
작업: T-P3-G6F1 수정 1
난이도: L2   모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: t-p3-108(브랜치 Jake0415/t-p3-108, 08122880). 이미 env가 있으니 worktree-env.ps1은 다시 돌리지 않아도 된다(DB가 깨졌을 때만 -Reset -Seed -TestAccounts).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- packages/rules/src/dict-batch.ts(+ 그 시험)만 이번에도 조정자가 허락한다 — 새 export 금지, 바꾼 packages 파일을 보고에 적는다. 그 밖의 packages/** 는 멈추고 ask.

## 할 일
1. **G6F1-01(높음)**: 엑셀 검증의 코드값 글자 규칙 판정(judgeCode)이 파일 행만 본다. 신청(dict-check.ctx 신청 준비)은 그룹의 기존 코드값까지 병합한 목록 전체를 검사하므로, 파일에 없는 기존 값이 현행 기준을 어기면 미리보기는 통과하고 신청에서 400이 난다. 07 문서 §E3에 맞춰 검증 단계에서도 **병합 목록**(기존 + 파일)을 신청 검사와 같은 규칙 · 같은 차단 수준으로 보고, 파일 밖 위반은 그 그룹(행 또는 그룹 단위 오류 — 목업 · 07 문서의 표시 방법을 따른다)으로 드러낸다. 신청 검사와 판정이 어긋나지 않는다는 단위 시험(RED → GREEN) + 가능하면 통합 시험 1건.
2. **D-121(조정자 결정) — dict-search-perf DB 몫 p95**: e2e/perf/dict-search-perf.spec.ts 253줄 부근 ‘23 §6-1 기준 — DB 몫 p95’ expect.soft를 dict-30k-perf와 같은 방식(D-117 보충)으로 **값 기록 + 경고**로 바꾼다(주석에 F-1250 · D-121). **API 왕복 p95 판정 · 실행 계획 판정 등 나머지 단언은 그대로 둔다.** 265 · 416 두 시험 모두 해당. 265를 한 번 돌려 통과 확인(416은 5만 적재라 메모리 5GB 이상일 때만, 아니면 안 돌렸다고 보고).
3. **dict-batch-perf:243 fixme(BH-excel-import-036 · 038 · 039 취소 흐름)**: 40분 안에서 불안정 원인을 찾아 고쳐 fixme를 푼다(시험 대기 방식이 원인이면 시험, 제품 경합이면 제품 — apps/web · apps/api 범위). 3번 연속 통과해야 푼 것으로 본다. 시간 안에 못 하면 fixme 그대로 두고 원인 · 재현율을 보고한다.
- 리뷰 02 · 03 · 04(중간)는 하지 않는다(후속).

## 검사(G1)
- typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch` · 통합 dict-batch.test.ts · E2E: s23-dict-excel-code-chars · s23-dict-excel-30k(메모리 5GB 이상일 때) · perf/dict-search-perf 265 · dict-batch-perf(3번 했다면).
- rules 수정을 E2E에 반영하려면 앞 회처럼 apps/api · apps/worker node_modules/@neodb/rules 임시 접합을 쓰고 끝나면 지운다(git 상태 깨끗). main 체크아웃 링크는 건드리지 않는다.
- 명령마다 통과 · 실패 · 건너뜀 수. trace:test · test:record 금지.

보고 → worker_done: 항목별 결과, 바꾼 파일, RED → GREEN, 수, 남은 것, 커밋 해시.
