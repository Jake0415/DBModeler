# T-P5-G6F6 수정 1 — 리뷰 1 높음 3건(되살림 분류 · 위치 보존, 표준 상태 시스템 범위, 긴 FK 사슬 스택 넘침)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — scratchpad 파일도 Write로).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 공동 편집(docs/impl/roles/collab.md) — packages/model-doc · apps/collab · apps/api 가져오기 경로(+ 아래 2번에 필요하면 packages/db 사전 조회). **공용 패키지를 건드리는 작업은 이것 하나만 돈다.**
- worktree t-p3-107, 브랜치 Jake0415/t-p5-g6f6(마지막 커밋 2165e434 — G6F2 e87a74de 위). main 병합은 하지 않는다. worktree 환경은 이미 준비됨(지난 회차의 worktree 전용 @neodb/model-doc 링크 그대로 써도 됨 — main 쪽 링크는 만들지 않는다).
- 모델 claude-opus-5-5 · medium · 회차 **수정 1**.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: 없음(다른 작업은 병합 대기).
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 리뷰 1 결과
C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g6f6r1.txt(gpt-6.2-sol · medium — 조정자가 docs/impl/reviews/T-P5-G6F6-review.md로도 옮김). 이전 지시서 docs/impl/specs/T-P5-G6F6.md, 결정 D-178.

## 고칠 것(막는 실패 — 이 셋)
1. **[TP5G6F6-01]** 확정본에서 되살릴 때 기존 분류 · 위치를 보존하지 않는다(import-build.ts:389 · apps/api/src/model-imports/plan-context.ts:57). 목업 import.html 276 · 280 · 289줄처럼 확정본의 분류와 전체 · 물리 보기 좌표를 빌더에 전달하고, **분류나 위치가 비었을 때만** 기본값(이름 접미사 분류 · FK 깊이 배치)을 쓴다. 회귀 시험: 확정본 cls=R인 PRJ_M을 되살리면 R 유지, 좌표 있는 확정본 엔터티는 그 좌표 유지.
2. **[TP5G6F6-02]** 가져온 속성의 표준 상태에 다른 시스템 전용 사전 항목이 반영된다(std-est.ts:70 · packages/db/src/judge-dict.ts:29). 커밋의 대상 시스템을 판정 입력에 넘기고 **기관 공통 + 대상 시스템 전용** 항목으로만 판정한다(사전 목업 dictionary.html:241 범위 규칙). DDL 리버스 점검이 같은 로더를 쓰면 그쪽도 같은 범위가 되게 함께 쓴다(복붙 금지). 회귀 시험: 시스템 B 전용 용어로 시스템 A 속성이 ok가 되지 않음(통합 시험).
3. **[TP5G6F6-03]** 긴 FK 사슬(예: 12,000 테이블)에서 배치를 켜면 `RangeError: Maximum call stack size exceeded`(import-build.ts:269). 깊이 계산을 명시적 스택(반복)으로 바꾸고 순환 차단 · 배치 순서(목업 공식)를 유지한다. 회귀 시험: 긴 사슬(1만 이상)에서 예외 없이 깊이 · 좌표가 맞음, 순환 · 자기 참조 그대로.
- 중간 TP5G6F6-04 ~ 07은 하지 않는다(followups F-1727 ~ F-1730). 단 06(std 값 범위 ok · comb · unreg만)은 2번을 고치며 같은 파일이면 함께 해도 된다 — 하면 보고에 적는다.
- 제품 결함을 더 찾으면 고치지 말고 재현과 함께 보고.

## 범위(쓰기 허용)
packages/model-doc · packages/db(사전 조회 범위만) · apps/collab · apps/api(model-imports · ddl 리버스 점검의 사전 로더) · 각 test · e2e/behaviors/p5-104-import-ddl.spec.ts. 금지: apps/web · 목업 · docs/* · package.json · 마이그레이션.

## 제출(G1 — 수정 회차는 고친 범위만)
npm run typecheck(worktree 사정은 지난번처럼 보고) · npm run lint · 바꾼 패키지 · 앱의 vitest · 관련 통합 시험(model-imports · 사전 로더를 쓰는 ddl 점검) · `npx playwright test e2e/behaviors/p5-104-import-ddl.spec.ts --workers=1` — 통과 · 실패 · 건너뜀 수, RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
