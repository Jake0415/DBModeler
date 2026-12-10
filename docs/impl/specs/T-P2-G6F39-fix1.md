역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 원래 지시서 docs/impl/specs/T-P2-G6F39.md, 리뷰 docs/impl/reviews/T-P2-G6F39-review.md, 결정 D-091(덧붙임 5)
작업: T-P2-G6F39 수정 1 — 리뷰 높음 2건(TPG6F39-01 · 02)
난이도: L2 (제품 — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: 기존 t-p2-g6f39(이미 환경 준비됨 — worktree-env 다시 돌리지 않아도 된다). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F39-01 (높음)** apps/web/src/pages/model/ModelPage.tsx 485줄 부근: 첫 저장 ACK 전에 시작한 workSync 조회(449줄 — 진행 중 요청 재사용)가 ACK 효과에 재사용되어, 그 응답이 저장 전 값(기록 없음)이면 그 버전을 ‘동기화 끝’으로 표시하고 다시 읽지 않음 → 배지에 ‘작업 시작’이 안 나옴. 고침: ACK 뒤 조회는 ACK 이후에 시작한 요청이어야 한다(진행 중 요청을 재사용했다면 그 결과에 이 버전 기록이 없을 때 ACK 이후 새 조회 한 번). 무한 다시 읽기 금지 — 버전마다 최대 한 번 추가. 회귀 단위 시험(요청 겹침 순서 재현)으로 RED→GREEN.
2. **TPG6F39-02 (높음)** apps/collab/src/batch/tx.ts 141줄 부근: 서버 묶음 경로를 타는 ‘표준 맞추기’ 적용이 그 영역의 첫 편집이면 작성 상태 기록(doing + 시작일)이 빠짐. 목업 model.html 2763(표준 맞추기 반영 = 편집) → 661 saveData → 416 workTouch, BH-model-534. 고침: 표준 맞추기 묶음 커밋에 같은 조건부 기록(touchWork와 같은 조건 · 같은 트랜잭션 · 감사 없음)을 넣는다. 엑셀 가져오기는 목업(import-excel.html 635 · 645, app.js 707)대로 **넣지 않는다**(F-805 그대로). 버전 행 잠금(FOR SHARE) 설계와 충돌하면 잠금 순서를 근거와 함께 보고에. 통합 시험: 표준 맞추기 첫 적용 뒤 doing · 시작일 · 작성 상태 감사 0건, 엑셀 가져오기 뒤 기록 없음.
- 리뷰 중간 TPG6F39-03(거부 경로 단언 · 동시 저장 성공 트랜잭션 하나)은 followups F-806으로 보냈다 — 고치지 않아도 된다.

## 범위
- apps/collab · apps/web(ModelPage.tsx · workRules.ts · 그 시험). 계약 · 공용 패키지 금지.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/collab apps/web/test/work-rules.test.ts <새 web 시험>` · `npm run test:integration`(collab 통합 포함). 출력은 파일로 받아 `grep -a "Test Files\|Tests \|FAIL"`만. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
