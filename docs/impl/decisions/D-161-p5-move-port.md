# D-161 — 영역 이동 · DDL 가져오기의 문서 반영: api → collab 포트(T-P5-102 · 103)

- 날짜: 2026-12-15 · 결정: 조정자(위임 모드) · 상태: 사후 검토 대기

## 문제
102 작업자가 질문했다(msg_74bb4880b308). 설계 §13(01-backend-architecture-v1.md 269줄 근처)은 영역 문서의 쓰기 주인을 collab 하나로 정했다. 그런데 101 계약에는 api가 collab에 이동을 요청하는 모양이 없다.
- packages/model-doc batch-protocol의 BATCH_KINDS에 move가 없다. domain collab-edit RPC에도 없다.
- api가 두 영역의 ydoc_updates를 DB에 직접 쓰면, collab이 열어 둔 문서와 순번이 어긋난다.
- collab batch types의 batchKind는 import_excel · restore · bulk뿐이다. 그래서 DDL로 기존 영역에 가져오기도 kind import_excel과 '엑셀 가져오기 전' 시점 이름으로 남는다.

## 결정 — A안
- **102(api)가 맡는 일**
  - move-plan과 막는 조건 판정
  - 두 영역 각각의 `model.edit` 권한 확인
  - 잠금 뒤 상태 재검사, 멱등(requestKey), baseSeq 확인, 감사
  - 문서 반영은 api 안의 포트 `MODEL_MOVE_PORT`로 collab을 부른다.
  - 요청 모양: `{ kind: 'move', requestKey, from: { areaId, ver, baseSeq }, to: { areaId, ver }, entityId, actor, origin, audit }`
  - 포트가 없으면(103 병합 전 · 시험 환경) 409 CONFLICT_STATE(collab_apply_pending)를 돌려준다. 엑셀 가져오기의 기존 영역 처리(D-038 선례)와 같다.
  - 경합 시험은 가짜 포트로 api의 잠금 · 재검사 · 멱등을 확인한다.
- **103(collab · model-doc)이 맡는 일**
  - 위 요청 모양을 받는 collab 쪽 처리를 만든다. 두 문서에 반영하고, 이동 중 편집을 막고, 실패하면 둘 다 원래대로 돌린다.
  - BATCH_KINDS에 `move` · `import_ddl`을 더한다(DB의 change_batches kind는 0043에서 이미 허용). DDL 가져오기는 kind `import_ddl`과 'DDL 가져오기 전' 시점 이름으로 남긴다.
- **병합:** 101 + 102를 먼저 병합하고 103을 병합한다. 103을 병합할 때 포트 연결(가짜 → 실제 collab 호출)을 103이나 다음 작업이 붙인다. 서로 맞지 않으면 조정자가 조정한다.

## 고르지 않은 안
- B안: collab 없이 api가 한 DB 트랜잭션에서 두 영역을 직접 갱신한다. 접속 중인 사람의 문서와 어긋나고 §13의 쓰기 주인 규칙을 어기므로 고르지 않았다.

## 되돌리기
포트 하나로 경계를 나눴으므로, 연결 방식을 바꿔도 api의 판정 · 권한 코드는 그대로 둘 수 있다.
