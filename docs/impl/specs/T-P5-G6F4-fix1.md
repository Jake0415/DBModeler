# T-P5-G6F4 수정 1 — 리뷰 1 높음 1건(엔터티 패널 판정 행 누락 시 재조회 없음)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(docs/impl/roles/fe.md) — apps/web.
- worktree t-p3-105, 브랜치 Jake0415/t-p5-g6f4(마지막 커밋 8a792a24 — E2E 재실행으로 그 뒤 커밋이 있으면 그 위에서). main 병합은 하지 않는다.
- 모델 claude-opus-5-5 · medium · 회차 **수정 1**.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: 952 수정 2(t-p3-106) · G6F6(packages/model-doc · apps/collab, t-p3-107). 남의 범위 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 리뷰 1 결과
docs/impl/reviews/T-P5-G6F4-review.md(gpt-6.2-sol · medium). 이전 지시서 docs/impl/specs/T-P5-G6F4.md.

## 고칠 것(막는 실패 — 이것 하나)
- **[TP5G6F4-01]** apps/web/src/pages/standardize/pn33.tsx:41 — 서버 판정 행이 아직 없으면(신규 속성 직후 그 속성만 빠지거나 목록이 비어 있음) `some(staleRow)`가 false라 재조회를 시작하지 않는다. 패널을 연 동안 worker가 판정을 끝내도 서버 판정이 안 보인다. 트리(apps/web/src/shell/objTreeRows.ts:69)는 빠진 속성도 대기로 센다.
  - 현재 엔터티에서 판정이 있어야 할 속성을 기준으로 **행 누락 + 지문 불일치**를 함께 대기로 보고, 둘 다 3초 간격 · 횟수 상한을 적용한다. 트리와 같은 규칙을 쓰면 함수를 나눠 쓴다(복붙 금지).
  - 회귀 시험: 첫 응답이 비었다가(또는 그 속성만 빠졌다가) 다음 응답에 판정이 들어오면 패널이 그 판정을 보여 줌 — RED → GREEN.
- 중간 TP5G6F4-02 · 03(followups F-1720 · F-1721)은 하지 않는다. 다만 01을 고치며 같은 판정 함수에서 03(sig 없는 행의 이름 비교)이 자연히 들어가면 보고에 적는다.
- 제품 결함을 더 찾으면 고치지 말고 재현과 함께 보고.

## 범위(쓰기 허용)
apps/web(src · test) · 이 작업의 e2e 파일. 금지: packages/* · apps/api · 목업 · docs/* · package.json.

## 제출(G1 — 수정 회차는 고친 범위만)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/<바꾼 시험>` · 판정 패널을 거치는 E2E 파일 하나(`--workers=1`, PN-31G 관련) — 통과 · 실패 · 건너뜀 수. 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
