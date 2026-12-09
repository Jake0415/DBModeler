역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F10-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F10-fix2.md(R1-01 ~ 03 · R1-05 고침, R1-04 F-746)
작업: T-P2-G6F10 재리뷰 2 — 수정 커밋 `a605ab70`만 본다(`git show a605ab70` — apps/web/src/pages/model-confirm/confirmRules.ts · ConfirmButton.tsx · ddl/AreaHead.tsx · apps/api/src/outputs/outputs.service.ts + 시험). worktree t-p2-g6f10.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R1-01 · 02 · 03 · 05가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). R1-04(F-746) · 재리뷰 1 이전 지적은 다시 적지 않는다.
## 중점
- R1-01: 옛 버전 잠금을 판정에서 뺀 뒤에도 권한(model.edit + **담당 범위**) · 예시 화면 · 다음 버전 이미 있음에서는 여전히 막히는지(잠금을 빼면서 다른 막음까지 빠진 길). 세션 잠금 중 stale-tab · revoked(권한 회수) 경우에 버튼이 열리는 회귀.
- R1-02: 성공 · stale 뒤 영역 조회 무효화를 기다린 다음 이동하는지, 새 버전 세션이 열리는지(시험이 세션 이름을 직접 확인하는지), 무효화 실패 때 이동이 막히는 길.
- R1-03: 409 stale + ver → 최신 버전 이동(목업 문구), ver 없음 → 기존 안내.
- R1-05: DDL 파일 이름 = 사본 schema_name ?? 지금 스키마, 조회 · 내려받기 둘 다.
- AreaHead.tsx areaKey 내보내기가 기존 useArea 동작을 바꾸지 않는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F10-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
