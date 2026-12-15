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
