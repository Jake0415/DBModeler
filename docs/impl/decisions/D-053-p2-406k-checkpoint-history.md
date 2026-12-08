# D-053 작업본 기록(406k) — 세 작업으로 나누기 · 되돌리기는 collab 묶음 RPC checkpoint_restore

- 날짜: 2026-12-08 · 결정: 조정자(위임 모드) · 상태: 사후 검토 대기

## 상황
- D-051로 신설한 T-P2-406k(작업본 기록 계약 + BE)의 지시서를 쓰다 확인 필요 7건이 나왔다(docs/impl/specs/T-P2-406k.md 끝).

## 결정(모두 작성자 추천안)
1. **되돌리기 경로**: API가 collab 내부 RPC 묶음 경로(403b `/internal/v1/.../batches`)를 부르고, 새 묶음 종류 `checkpoint_restore`를 더한다. 잠금 · 재검사 · before_restore 시점 · item_changes · change_batches · 감사 · 접속자 알림 · 동료 편집 보호(409)는 기존 묶음 흐름을 그대로 쓴다. 권한 판정 · Idempotency-Key · 감사 문구는 API에 둔다. 기존 `restore`(가져오기 취소)는 그대로 둔다.
2. **세 작업으로 나눈다**(쓰기 범위 규칙):
   - 406k(계약, L2)
   - 406kc(공동 편집, L3 — model-doc · apps/collab)
   - 406kb(BE, L2 — apps/api)
   
   406k를 먼저 병합한다. 그 뒤 406kc · 406kb를 함께 시작하고, 406kb는 406kc 병합 뒤 실제 collab 통합 시험을 통과해야 제출한다.
3. 비교 · 종속 규칙 · 적용 함수는 model-doc을 기준으로 둔다. 406r 웹 시점 비교는 연결 작업에서 교체한다(406r이 시작 전이면 406r 할 일 8에 덧붙임).
4. 이름 붙인 시점(manual)은 W2이므로 operation을 넣지 않는다.
5. 전체 되돌리기의 ‘알림 센터에도’는 하지 않는다. 저장소에 알림 센터가 없으므로 collab 묶음 알림 `mode:'all'`만 하고 F-543으로 보낸다.
6. 마이그레이션에 데이터를 지우지 않는 null 허용 열 2개를 더한다: `ydoc_checkpoints.stats`, `change_batches.request_key` + 부분 고유 색인. 번호는 501(0013) 병합 뒤 **0014**다. 그래서 **406k는 501 병합 뒤 시작**한다(마이그레이션 journal 충돌 방지 · 계약 작업 한 번에 하나).
7. BH-520의 ‘남이 바꿈 · 이름’ 행은 `modelCheckpointChanges`로 채운다. F-530은 그대로 둔다.
- 30일 넘은 자동 시점을 하루 하나로 줄이는 일은 P6로 미룬다(F-544).

## 되돌리기
- 작업 나누기 · 경로 결정이다. 마이그레이션은 null 허용 열 추가뿐이라 열을 지우면 되돌아간다.
