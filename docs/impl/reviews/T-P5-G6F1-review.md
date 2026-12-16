# T-P5-G6F1 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-16 16:50) — dc2f2ce6

치명 0 · 높음 0 · 중간 1 · 낮음 0

[TP5G6F1-01] 중간 · [p5-402-w2.integration.ts:69](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/packages/db/test/integration/p5-402-w2.integration.ts:69) · 처리기 등록을 소스 문자열로 확인해 해당 줄을 주석 처리해도 통과하고, 따옴표만 바꿔도 실패한다. TP5402-01의 등록 조건은 기존 worker 등록표 테스트에서 실제 `productionOutboxHandlers`의 해당 항목이 함수인지 확인하고, DB 시험에서는 0046의 토픽 허용과 미등록 토픽 거부를 검증한다.

- **p5-412** — G6의 39줄 실패(`1` 대 `0`)는 첫 동기화 ACK가 늦게 도착하는 서버 경로와 일치한다. 대기는 시험 쓰기 전에 끝나며, 삭제된 새 참조의 거부와 조회 중 세션 종료에 대한 ACK·저장 단언은 그대로다.
- **p3-301-upgrade** — 0029에서 읽은 기존 열의 값과 행을 업그레이드 후 비교하고, 기존 열의 존속과 `applied_seq` 추가도 확인한다.
- **p5-402-w2** — 0046·`606c5fff`의 토픽 활성화와 일치한다. `model.nope`의 `23514 events_topic_ck` 거부 단언과 기존 추적 태그가 유지됐다.

`git diff --check` 통과. 통합 시험은 재실행하지 않았다.

## 조정자 판정
- 막는 지적 없음 → 병합. TP5G6F1-01(중간)은 followups F-1715.

## 병합 · G4 (2026-12-16 17:08)
- 병합 90c28a4f. G4: build · tc · lint 통과, vitest 722 파일 중 1 실패(packages/rules/test/ddl-parse.test.ts 8천 테이블 시간 비교 9.6배 > 8배 — 작업자 3명 동시 부하, 이 작업과 무관). 그 파일만 다시 돌려 51/51 통과(불안정 시험 1회 재실행) → 통과 · push.
