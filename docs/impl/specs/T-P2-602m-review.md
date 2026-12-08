역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602m.md, 결정 docs/impl/decisions/D-050-p2-602-model-doc-std-marks.md, followups F-498 · F-008 · F-553 · F-554 행
작업: T-P2-602m 리뷰 — 범위 `e5b74a4...96779fa`(worktree t-p2-602m, 브랜치 Jake0415/t-p2-602m, 커밋 21f3aa0 model-doc · 96779fa collab). 공동 편집 L3로, 범위는 다음과 같다.
- model-doc 선택 칸(AttrSnap s · reqDoc · exReason · term / EntitySnap reqDoc · term · ix · uks / RelationSnap xg · noFk / EntityRef.ver)
- 쓰기 함수(setAttrStd · setEntityStd · setEntityKeys · setRelationMarks) · toDdlExtra
- collab F-553(send-gate asContent · broadcastContent) · F-554(resync 인스턴스 비교)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 해시 보존: 새 칸이 없는 기존 문서 · 확정본 스냅샷의 정규화 문자열 · 해시가 바뀌지 않는가(SCHEMA_VER 그대로). 값을 지우면 칸이 빠지는가.
- 쓰기 함수: 한 transact · 틀린 입력이면 문서를 그대로 두고 던지는가. ix · uks의 속성 id 정리(지운 속성)가 맞는가. 배타 묶음 해제가 맞는가.
- toDdlExtra: packages/rules DdlExtra와 구조가 같고 std-judge 입력으로 맞는가(def ← defaultValue 대응 포함).
- 쓰기 검증(validate.ts): 새 칸의 형식 검사가 collab 편집 검사에서 정상 편집을 거부하지 않는가. 틀린 형식은 거부하는가.
- F-553: 문서 내용을 담은 방송(fixed 등)이 보내는 순간 문을 거치는가. asContent 표시가 붙든 뒤에도 유지되는가. 실제 방송 경로를 시험하는가.
- F-554: 예약 당시 인스턴스가 바뀌면 재시도하지 않는가.
- model-doc이 @neodb/*에 의존하지 않는가(상수 복제 + 같음 시험).
- 조정자 결정(지적하지 않음): pm(마지막 반영 물리 모델)은 문서 칸으로 두지 않음 — F-559. ‘FK 짝 빼기’ 함수는 범위 밖.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602m-). 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
