역할: fe
작업: T-P3-015b 수정 1 (리뷰 1: 치명 2 · 높음 4 · 중간 2)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-015b(b2f36bb8)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. 시험 먼저 → RED → GREEN.
범위: 015b와 같다. 계약 · 서버를 바꿔야 하면 멈추고 ask.

## 고친다
1. **[02 치명] XdiffDialog.tsx:32** — [값 고르기]가 창을 열 때의 값 전체를 저장해 동료가 그사이 바꾼 값을 덮는다. **사용자가 고른 칸만** 쓰고, 저장 직전에 현재 값이 창을 열 때와 다르면 그 항목은 쓰지 않고 다시 고르게 알린다.
2. **[03 높음] checkWrites.ts:35** — 정의 일괄 저장도 입력/업로드 시점의 값을 기억해 두고, 쓰기 직전 다르면 덮지 않고 알린다(바꾼 칸만 쓴다). 1과 같은 도우미 하나로.
3. **[04 높음] fkCand.ts:214** — 중복 해소 창이 열린 동안 후보의 부모 테이블 · 컬럼이 바뀌면 옛 부모로 연결된다. 적용 직전 다시 판정해 달라진 후보는 빼고 이유를 보인다(목업 model.html 1338 ~ 1340).
4. **[05 높음] BulkBar.tsx:26** — 그 영역에 model.edit이 없으면 일괄 처리 단추를 **숨긴다**. 편집 권한은 있는데 검토 중 · 확정이면 흐리게 + 이유(목업 308 · 1333).
5. **[06 높음] CheckPanel.tsx:61** — 일괄 FK 처리의 [실행 취소]가 그 처리의 ‘미처리 이유’ 목록도 비운다.
6. **[07 중간, 시험] model-p3cov 487** — 받은 CSV의 머리글과 예상 엔터티 · 속성 행을 단언한다.

## 고치지 않음
- 01(양식 내려받기 감사): 화면용 API가 없다 → F-1135(다음 계약 작업, 관문 전 처리). 이 작업에서는 하지 않는다.
- 08 → followups.

## 검사(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험>` · 바꾼 E2E만 **파일 하나씩 `--workers=1`, 여유 메모리 4GB 이상일 때**. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.** 보고 → worker_done: 항목별 결과 · RED→GREEN · 수 · 커밋 해시.
