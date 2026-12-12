
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).

# T-P4-004b 수정 1 — 리뷰 1 막는 실패

## 작업
- worktree t-p3-111, 이 작업 브랜치 그대로 이어서. main을 다시 합치지 않는다.
- 모델 claude-opus-5-5 · medium(수정 1). 지시서 docs/impl/specs/T-P4-004b.md 그대로. 쓰기 범위 apps/web(+ e2e/behaviors/p4-008-flow.spec.ts MD-42 사례).
- 전제: 서버(T-P4-002 수정 1, D-129)가 판정 응답에 겹친 W-CAND 행의 **candSt**(후보 상태, 다른 영역 후보도), 후보에서 온 W-PEND 행의 **candSt**, W-PEND의 **docId**(볼 수 있는 문서만, 아니면 null)를 채운다 — std-align 응답 계약(apps/api/src/std-align/std-align-contract.ts 562 · 569) 그대로. 화면은 이 칸을 쓴다.
- 고칠 것([리뷰](../reviews/T-P4-004b-review.md)):
  - **TP4004b-04 · 05(높음 · 중간)**: StandardizePage.tsx:270 — W-CAND 상태를 /candidates?area= 영역 후보 전체 조회로 찾지 말고 **판정 행의 candSt**를 쓴다. 영역 후보 순차 조회(최대 150회)를 없앤다.
  - **TP4004b-01(높음)**: AttrTab.tsx:93 — 후보가 신청 중으로 바뀌어 W-PEND가 와도 ‘· 후보’ 표지 유지(목업 model.html:1023). 후보에서 온 W-PEND는 candSt가 있는 행으로 구별한다. W-CAND → W-PEND 바뀜을 시험에.
  - **TP4004b-02(높음)**: dx.ts:58 — W-PEND 문구에 docId가 있으면 신청번호를 붙이고, 없으면 ‘승인 대기’만(목업 standardize.html:181). 두 경우를 시험에.
  - **TP4004b-03(높음)**: StandardizePage.tsx:821 — 토스트 [다시 시도]로 등록이 성공해도 판정(STD_KEY)을 다시 읽지 않는다. 최초 등록과 재시도가 같은 성공 처리를 쓰게 하고, 재시도 시험에 행의 W-CAND 전환 단언.
- 고치지 않는 것: TP4004b-06(F-1338).
- 시험: 단위 RED → GREEN. 서버 칸이 아직 이 브랜치에 없으므로 단위는 모의 응답으로. E2E [MD-42]는 한 번 돌려 결과만 적는다(서버 몫 때문에 실패하면 그대로 두고 보고).
- G1: typecheck · lint · apps/web vitest(바뀐 파일) · 위 E2E 하나 `--workers=1` — 명령마다 통과 · 실패 · 건너뜀 수.
