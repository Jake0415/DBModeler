# T-P4-E2ER — 미룬 E2E 다시 돌리기(002 · 003 · 004b · 005 · 008 병합 뒤)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 역할: qa. 모델 claude-opus-5-5 · medium. worktree t-p3-101 — 조정자가 `git merge --ff-only main`(2203bb03) 해 두었다. 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed`(이 worktree DB만) → `npm run e2e:db:reset -- --snapshot`.
- **쓰기 범위: 없음(돌리고 보고만)**. 시험이 틀렸다고 판단되면 고치지 말고 근거(파일:줄 · 목업 줄)를 보고한다. 제품 결함이면 재현 절차 · 원인 후보를 보고한다.

## 돌릴 것(파일 하나씩 `npx playwright test <파일> --workers=1`, 여유 메모리 5GB 이상일 때)
1. `e2e/behaviors/p4-008-flow.spec.ts` — 특히 [MD-42](004b 화면 + 002 서버 candSt/docId · D-129 읽기 겹치기).
2. `e2e/behaviors/p4-008-excel-import.spec.ts` — BH-excel-import-075 · 076(008).
3. 005 산출물 행 BH-outputs-019 · 008 — `grep -rln "BH-outputs-019\|BH-outputs-008" e2e`로 파일을 찾아 그 파일만(없으면 '태그 없음'으로 보고).
4. 공통표준 match=list 실제 검색(003 · 002 서버) — `e2e/behaviors/std-common-new.spec.ts` · `e2e/behaviors/dictionary.spec.ts` 중 match=list · 검색 · 필터 시험(`--grep`으로 좁혀도 됨).
5. `e2e/behaviors/req-g6b16-a.spec.ts` SC-18(/std-common MessageParamError — F-1344 재현 확인).

## 보고
- 파일마다 통과 · 실패 · 건너뜀 · fixme 수, 실패마다 시험 제목 · 첫 오류 줄 · 판단(제품 결함 / 시험 문제 / 환경). 불안정해 보이면 한 번만 다시 돌려 결과 둘 다.
