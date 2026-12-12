역할: fe
작업: T-P3-G6F4 수정 3(high) — worktree t-p3-111, 리뷰 대상 d1bc5399..24578baf(남은 행 E2E)
모델 · effort: claude-opus-5-5 · high   회차: 수정 3
먼저 읽기: docs/impl/roles/_common.md, 리뷰 docs/impl/reviews/T-P3-G6F4-review.md(‘이어서 E2E 리뷰’), 동작 목록 docs/impl/trace/behaviors/excel-import.json · model.json의 해당 행
**시간 상한 60분.** 못 고친 행은 그 행의 추적 태그를 빼고(단언을 약하게 하지 말고) 보고에 이유를 적는다.

## 할 일(시험만 — 제품 코드는 고칠 필요가 확인될 때만)
1. G6F4E-01(높음) excel-import-g6f4b.spec.ts:80 BH-026: 1단계 강조와 허용 구간 밖 dropEffect: none을 각각 단언.
2. G6F4E-02(높음) :197 BH-126: 계정 변경 뒤 세 동작(저장 · 신청 · 바구니)을 각각 실행하고 저장값 · 신청 상태 · 바구니 상태가 그대로인지 단언.
3. G6F4E-03(높음) :232 BH-122: 검수 기준 변경과 사전 변경 두 사례 모두 안내 문구(vX → vY 포함) · 버튼 차단을 단언하고, 묶음이 신청 전 상태로 남는지(신청이 생기지 않음) API로 확인.
4. G6F4E-04(높음) s18-first-standardize.spec.ts:344 BH-model-472: 가져오기 직후 모델 화면을 열고 같은 화면에서 진행 띠가 나타나는지 단언한 뒤에 fresh를 기다린다(API 선대기로 화면 재조회를 건너뛰지 않게). 제품 띠 재조회(3초×10)가 긴 재빌드보다 먼저 끝나 띠가 사라지는 문제가 보이면 보고(고치지 말고 — 조정자 판단).
5. 중간(가능하면 보강, 아니면 태그 빼기): 05 BH-085 편집 권한에서 규칙 펼침 · T-ABBR sec=naming 이동 / 06 BH-096 칩마다 남는 행 이름 단언 / 07 BH-108 첫 행 · 200번째 행 · 201번째 행 없음 단언.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).
## 검사
typecheck · lint · E2E excel-import-g6f4b · s18-first-standardize(각각 --workers=1, 필요하면 임시 접합 — 끝나면 지움). trace:test · test:record 금지.
보고 → worker_done: 지적별 처리(보강 · 태그 뺌), 통과 · 실패 · 건너뜀 수, 커밋 해시.
