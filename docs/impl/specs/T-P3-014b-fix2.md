역할: be
작업: T-P3-014b 수정 2 (재리뷰 1: 높음 4 중 3건)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-014b(b4021cbf)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. 시험 먼저 → RED → GREEN.
범위: 014b와 같다 + **packages/domain/src/outputs.ts의 DDL_RENDERER_VER 한 줄과 packages/model-doc/src/std-marks.ts · packages/rules/src/ddl.ts(아래 항목만)** — 이번만 조정자가 허락한다. 그 밖의 packages는 건드리지 않는다.

## 고친다
1. **[R1-02] std-marks.ts:144** — 두 엔터티가 같은 속성 id를 쓰면 뒤쪽 기본값이 앞쪽 컬럼에도 나온다. 겹친 id의 def도 다른 칸(s · term …)처럼 잘못된 쪽에 나가지 않게 한다. 엔터티와 속성의 조합으로 찾을 수 있으면 그렇게, 계약 모양(DocDdlExtra.attrs)을 바꿔야만 하면 겹친 id의 기본값은 **엔터티 쪽 값**(DdlAttr에 이미 있거나 실을 수 있는 자리)으로 옮기고, 그것도 안 되면 ask. 시험: 같은 속성 id · 다른 기본값 두 엔터티.
2. **[R1-03] ddl.ts:540** — PK 이름(패턴)과 UNIQUE 이름이 겹치면 CREATE가 실패한다. UK 이름을 이미 쓴 제약 이름과 겹치지 않는 다음 번호로 만든다(겹치지 않을 때의 이름은 지금 그대로). 시험 하나.
3. **[R1-04]** 같은 스냅샷의 DDL 글자가 바뀌었으니 DDL_RENDERER_VER을 1 → 2로 올리고, 골든 · 시험 · 생성물을 맞춘다.

## 고치지 않음
- R1-01(기본값 글자를 타입 · 방언에 맞게 검증): 사양인 목업(ddl.html 270 · 288)이 a.def를 그대로 내보낸다 → 조정자 기각.

## 검사(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 범위>`(packages/rules · model-doc · domain · outputs) · outputs 통합 시험. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.** 보고 → worker_done: 항목별 결과 · RED→GREEN · 수 · 커밋 해시.
