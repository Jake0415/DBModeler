역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-FC1.md, 리뷰 원문 docs/impl/reviews/T-P2-FC1-review.md
작업: T-P2-FC1 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-fc1, 마지막 7d11622)에서 이어서. 리뷰(sol medium)의 높음 3건을 고친다. **먼저 `git merge main`** — main에 UX1 목업 · 407g(ModelPage presence) · 707g(가져오기 취소 셈: remove = 엔터티 수 · relations = 양 끝 중 지울 엔터티 있는 관계)가 들어갔다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 높음 3건 채택
- **TPFC1-01** `ImportUndo.tsx:172` — 고친 항목을 ‘함께 지우기’로 고르면 ‘남김’ 수만 줄고 ‘지울 것’ · ‘함께 지워지는 관계’는 처음 값 그대로인데, 실행은 alsoRemove를 반영해 다시 계산한다. 고를 때마다 그 선택(alsoRemove)으로 dryRun을 다시 불러 세 수치를 갱신하고, 그 dryRun 결과(seq)를 기준으로 실행을 확인받는다(26 §8-1). 시험: 체크 → 세 수치가 서버 응답대로 바뀜.
- **TPFC1-02** `flow.ts:273` — 도메인 이름을 기다리는 동안 행이 사라지거나 제안 도메인이 바뀌고 이전 조회가 실패하면, 최신 행 대조 전에 invalid로 끝나고 남은 정상 행까지 막힌다. 이름 조회 직후 최신 행과 대조해 **살아 있는 신청 행만** 검증 · 사라진 행은 제외 · 바뀐 행은 다시 고르게(T-P2-504r.md:9 행 고정 규칙). 회귀 시험: 조회를 지연시킨 뒤 행 삭제 / 제안 도메인 변경.
- **TPFC1-03** `ModelPage.tsx:1193` — ver 판정이 취소 단추에만 걸려, 작업본 기록 ‘가져오기’ 목록 · 탭 숫자에 다른 버전 · ver null 적용 건이 섞이고, 같은 버전의 취소 완료 건은 빠진다. 목업(model.html 2440 부근 importLog(AREA, VER))대로 목록을 지금 ver로 거르고 취소 완료 행은 ‘취소함’으로 보인다. 취소 가능 여부는 단추에서 · 머리 띠는 undoableHere. 취소 완료 건을 받으려면 API 조회 조건(상태 필터 등)이 이미 있으면 쓰고, **계약 · API에 없으면 목록 거르기만 하고 ‘취소함’ 표시는 보고로 남긴다**(조정자가 계약 작업으로). **T-P2-705f가 ModelPage.tsx를 함께 고치는 중** — 이 파일은 가져오기 목록 부분만 최소로.
- 중간 04(셸 토스트가 도착 경로에 묶이지 않음) · 05(checkpointId null인데 ‘시점을 남겼습니다’ 문구)는 followups F-666 · F-667로 보냈다 — 손대지 않는다. 고친 곳 밖으로 넓히지 않는다. RED → GREEN.
## 검사(수정 회차 — 고친 범위만)
- `npm run typecheck` · `npx tsc -p apps/web/tsconfig.json --noEmit` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize apps/web/test/model-recover-page.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트 · sed로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TPFC1-01 · 02 · 03’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
