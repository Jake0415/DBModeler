# T-P5-103 리뷰 기록

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 c0adfcad
치명 1 · 높음 3 · 중간 1 · 낮음 0 → **막는 실패 4 → 수정 1**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5103-01 | 치명 | apps/collab/src/batch/move-run.ts:47 | 빼기 뒤 권한 회수 · 원본 판 고정이면 원본 복구도 거부 → 엔터티가 양쪽에서 사라짐 | 수정 1 |
| TP5103-02 | 높음 | apps/collab/src/batch/kinds/move.ts:21 | 재응답이 권한 재검사 전 · 키가 본문에 묶이지 않음 | 수정 1 |
| TP5103-03 | 높음 | apps/collab/src/doc-ctl.ts:476 | 이동 중 편집 막기가 참조 사본 좌표 · 새 관계를 놓침 | 수정 1 |
| TP5103-04 | 높음 | apps/collab/src/batch/kinds/move.ts:48 | collab에서 두 영역 같은 시스템 확인 없음 | 수정 1 |
| TP5103-05 | 중간 | packages/model-doc/src/undo.ts:4 | 지시서(이동도 한 단계 되돌리기)와 목업 · 101 계약(Ctrl+Z 기록 끊기)이 다름 — 구현은 목업대로 | F-1607 |

- 리뷰어 확인: 작업자가 heredoc · sed -i로 바꾼 부분(index.ts 내보내기 3줄 · 시험 import 1줄)은 범위 안. `git diff --check` 통과.
- 조정자 판단(followups): COLLAB_CHECK_NEW_REFS 기본 끔 F-1610 · before_move 체크포인트 F-1608 · 이동 막기 메모리 보관 F-1609.

## 재리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 d72c3a9b
치명 1 · 높음 1 · 중간 0 · 낮음 0 → **막는 실패 2 → 수정 2**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5103-01 | 치명(안 고쳐짐) | apps/collab/src/batch/move-run.ts:68 · 52 | 복구 503 3회면 원본에서 빠진 채 끝남 · 권한 회수 실행자 재요청이 403에서 막혀 복구 못 함 | 수정 2 |
| TP5103-02 · 03 · 04 | — | — | 고쳐짐 | — |
| TP5103-06 | 높음(이번 수정 회귀) | apps/collab/src/batch/tx.ts:111 | 고정 중 복구가 커밋돼도 api는 기존 고정 값만 비교 → 엔터티 빠진 스냅샷으로 확정 신청 | 수정 2 |

## 재리뷰 2 (2026-12-15, gpt-6.2-sol medium) — 커밋 4007649d
치명 1 · 높음 4 · 중간 0 · 낮음 0 → [D-162](../decisions/D-162-p5-collab-single-process.md)(collab 한 프로세스 전제)로 높음 3 followups → **막는 실패 2 → 수정 3(Codex Astra high)**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5103-01 | 치명(안 고쳐짐) | apps/collab/src/batch/move-recover.ts:35 · move-run.ts:74 | 복구 3회 실패 뒤 원본이 먼저 고정되면 엔터티 빠진 채 확정 · 권한 유효한 같은 키 재요청이 복구 대신 넣기 재시도 | 수정 3 |
| TP5103-06 | 높음(여러 인스턴스 부분) | apps/collab/src/batch/tx.ts:172 | 다른 인스턴스 메모리 고정 직후 DB 기록 전 복구면 rev 그대로 | F-1615(D-162) |
| TP5103-07 | 높음 | move-recover.ts:222 | 실행 중 키를 로컬에서만 확인 → 다른 인스턴스 이동 취소 가능 | F-1616(D-162) |
| TP5103-08 | 높음 | apps/collab/src/move-hold.ts:72 | 다른 인스턴스 복구 완료 뒤 이 인스턴스 막기 남음 | F-1617(D-162) |
| TP5103-09 | 높음(수정 2 회귀) | move-recover.ts:148 | 오래된 메모리 문서에서 빼기 기록 없이 막기 해제 · reverted: true | 수정 3 |

- **103 병합 전 확인(D-163)**: api ↔ collab 이동 재시도 키 규약 통일(공용 키 함수 또는 collab이 requestKey 그대로 저장) + 실제 collab 재시도 통합 시험. 맞지 않으면 막는 실패.

## 재리뷰 3 (2026-12-15, gpt-6.2-sol high) — 커밋 e763e3f2
치명 0 · 높음 1 · 중간 0 · 낮음 0 → **막는 실패 1 → 수정 4(Codex gpt-6.2-astra high)**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5103-01 | 높음(남음) | apps/collab/src/batch/move-run.ts:64 | 미완료 이동 원본 고정은 막힘. 복구 진행 중 같은 키 재요청이 넣기를 다시 불러 423 대신 409 | 수정 4 |
| TP5103-09 | — | move-recover.ts:110 | 고쳐짐 | — |

- 수정 4 결과(커밋 1d500431, RED f3db8c2b): collab 단위 259 · 통합 p5-103.move 17 통과. 재리뷰 4(Sol high) 진행.

## 재리뷰 4 (2026-12-15, gpt-6.2-sol high) — 커밋 1d500431
치명 0 · 높음 0 · 중간 1 · 낮음 1 → **통과**. TP5103-01 고쳐짐. TP5103-10(중간) → F-1627, TP5103-11(낮음) → F-1628.
- 병합 조건(D-161 · D-163): main 병합 · 키 규약 통일 · MODEL_MOVE_PORT 실제 collab 연결 · 실제 collab 재시도 통합 시험 → [수정 5](../specs/T-P5-103-fix5.md)(Codex astra high, 마지막 회차).

- 수정 5 결과(커밋 6d29efdd, Codex astra high): 키 규약 · 실제 포트 · 제3영역 참조 반영(B안) · 실제 collab 재시도 통합 시험. 단위 681 · 통합 38 ~ 39 통과(작업자 보고).

## 재리뷰 5 (2026-12-15, gpt-6.2-sol high) — 커밋 6d29efdd
치명 0 · 높음 2 · 중간 1 · 낮음 0 → 마지막 회차 — **조정자 결정 D-165: 채택 · 병합, 남은 높음은 T-P5-103b**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5103-12 | 높음 | apps/collab/src/batch/kinds/move.ts:207 | A→B의 참조 반영 전에 B→C가 끝나면 사라진 B를 가리키는 제3영역 참조가 refsFollowed에 들어감 — 연쇄 이동 직렬화 | F-1637 [속도] · 103b |
| TP5103-13 | 높음 | apps/collab/src/batch/move-follow.ts:39 | 참조 결과 감사 저장 실패 시 커밋한 이동 · 참조 변경이 남고 api 409 — 되돌리고 500 SERVER_AUDIT_FAILED | F-1638 [속도] · 103b |
| TP5103-14 | 중간 | apps/api/src/model-cross-area/collab-move.client.ts:36 | 503 + audit_failed 본문을 확정 실패로 분류 — 503은 결과 불명(CollabApplyClient 선례) | F-1639 · 103b에 함께 |

- 병합 조건 4개(D-161 · D-163 · 실제 collab 재시도 통합 · TP5103-01 ~ 11)는 지적 없음. 103b는 D-166(사용자 지시)으로 구현 · 리뷰 모두 Codex Astra 6.3 high.

## T-P5-103b 리뷰 1 (2026-12-15, gpt-6.3-astra high — D-166) — 커밋 d573a55b
치명 0 · 높음 1 · 중간 1 · 낮음 0 → **막는 실패 1(이번 수정 회귀) → [103b 수정 1](../specs/T-P5-103b-fix1.md)**(Astra 6.3 high)

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5103-12 · 13 · 14 | — | — | 고쳐짐 | — |
| TP5103-15 | 높음(회귀) | apps/collab/src/batch/move-follow.ts:39 | 제3영역 하나의 적재 · 쓰기 차례 확보 실패가 이동 전체를 취소 — 전에는 그 영역만 refsLater | 수정 1 |
| TP5103-16 | 중간 | apps/collab/src/batch/move-run.ts:110 | 이전 버전에서 대상 커밋 뒤 참조 감사 전 중단된 이동의 같은 키 재시도 복구 | F-1640 |

- 103b 수정 1 결과(커밋 1db77f16, gpt-6.3-astra high): move-follow.ts 참조별 준비 실패 격리 — 실패 영역만 refsLater. 통합 p5-103.move 24 · collab 단위 260 통과.

## T-P5-103b 재리뷰 1 (2026-12-15, gpt-6.3-astra high — D-166) — 커밋 1db77f16
치명 0 · 높음 0 · 중간 0 · 낮음 0 → **통과**. TP5103-15 고쳐짐, 12 · 13 유지. D-165의 남은 높음 2(F-1637 · F-1638) · F-1639 닫음. 병합.
