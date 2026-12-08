역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602.md · T-P2-602-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-602-review.md
작업: T-P2-602 재리뷰 1 — 범위 `d5b6d33...a502967`(worktree t-p2-602, 수정 1 커밋). **속도 규칙 1: 이전 지적(TP2602-01 ~ 06)이 고쳐졌는지 + 고친 부분만 본다.** 새로 나온 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01 rev 재검사 · 커밋 시 고정 키 · 순번 · 해시 · 만료 확인 / 02 내부 고정 키 freezeKeyOf(사용자 · HTTP 키 · 시도 UUID) — 같은 HTTP 키 재시도가 만료까지 409 FROZEN이 되는 동작 변화가 회귀인지 / 03 오류 스키마 보존 · 생성물 · openapi.test 단언 완화가 정당한지 / 04 세이브포인트 / 05 snapshotDocAccess 공용 · done 한정 제거가 계약에 맞는지 / 06 typeRulesVer.
- 조정자 결정(지적하지 않음): domain collab-rpc.ts 48줄 주석 정정은 F-538. 602c 연동은 602c 병합 뒤.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n(치명 n · 회귀 높음 n) 또는 통과, 이전 지적마다 고침 / 안 고침(일부) 판정 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
