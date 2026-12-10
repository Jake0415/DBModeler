역할: fe (이번 회차는 apps/api approvals도 — D-091 덧붙임 9 예외 그대로)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, docs/impl/roles/be.md(가드 + 서비스 재검사), docs/impl/roles/qa.md(E2E 규칙), 원래 지시서 docs/impl/specs/T-P2-G6F37.md, 리뷰 docs/impl/reviews/T-P2-G6F37-review.md, 결정 D-091 덧붙임 9 · 16
작업: T-P2-G6F37 수정 1 — 리뷰 높음 3건(TPG6F37-01 ~ 03)
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: 기존 t-p2-g6f37(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F37-01 (높음)** e2e/behaviors/req-g6b16-c.spec.ts 395줄: OUT-R04를 보류하면서 P2에서 가능한 **카드 전환 → 선택 표시 · 패널 제목** 단언까지 빠졌다(덧붙임 16은 ‘선택 테이블 산출’만 P3). 고침: 활성 SC-38(또는 P2 행 태그가 맞는 활성 시험)에 카드 전환 · 선택 표시 · 패널 제목 단언을 목업 줄 근거와 함께 넣는다. OUT-R04 fixme는 선택 테이블 산출 부분만 남긴다.
2. **TPG6F37-02 (높음)** apps/api/src/approvals/apply.sql.ts 152줄 beforeFields · approvals.service.ts editState: 이전 값을 신청 종류별 허용 칸으로 거르지 않아 변경 대상이 아닌 내부 DB 칸이 결재 상세 `before`로 저장 · 반환될 수 있다. 고침: `pickAfter`와 같은 종류별 허용 목록으로 before도 제한. 통합 시험 RED→GREEN: ① 허용 목록에 없는 키를 넣은 신청 → before에 그 칸 없음 ② 사용 중지 · 삭제 신청의 before 범위 ③ 정상 변경 신청은 바뀌는 칸의 이전 값만.
3. **TPG6F37-03 (높음)** apps/web/src/pages/dictionary/DictionaryPage.tsx 1044줄 이력 타임라인: 처리 사유가 안 보이고, 빈 문자열과 NULL을 같은 ‘(빈 값)’으로 보인다. 근거 목업 dictionary.html 377 · P2 행 BH-dictionary-085(‘(빈 문자열)’ · ‘(NULL)’ 구분). 고침: 상세 이력에 사유와 원래 값 구분을 전달(계약에 칸이 없으면 고치지 말고 ask), 이력 탭 단위 시험 RED→GREEN(사유 표시 · 빈 문자열 · NULL 세 경우). 공유 변환(fromDetailHistory · toRow)을 바꾸면 변경 내역 화면 회귀가 없는지 그 단위 시험도 돌린다.
- 낮음 04(MD-06 시험 제목이 본문과 반대)는 제목 한 줄만 고쳐도 된다(선택).

## 범위
- apps/web · apps/api/src/approvals(위 두 파일과 그 시험) · 맡은 시험 파일. 계약 · 공용 패키지 · 목업 금지(필요하면 ask).

## 검사(G1 — 고친 범위만)
- 먼저 main을 병합.
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web · api 시험 파일>` · `npm run test:integration`(approvals 통합 포함) · `npx playwright test e2e/behaviors/req-g6b16-c.spec.ts e2e/behaviors/req-g6b16-a.spec.ts`(실패 0 · fixme 외 건너뜀 0) + 이력 탭을 덮는 E2E가 있으면 그 파일. 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 60분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
