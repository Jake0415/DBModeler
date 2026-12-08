# D-050 602 확정 신청 검증의 속성 표준 표시 칸 — model-doc 계약 작업(T-P2-602m)으로 분리

- 날짜: 2026-12-08 · 결정: 조정자(위임 모드) · 상태: 사후 검토 대기

## 상황
- 602 작업자 중간 보고(msg_0c7104bf8ee8): model-doc `toSnapshot`(packages/model-doc/src/snapshot.ts 114줄)이 속성 표준 표시(`s` 표준 상태 · `reqDoc` 연결한 용어 신청 · `exReason` 표준 예외 사유)를 내보내지 않는다. 그래서 확정 신청 검증의 stdJudge(packages/rules/src/std-judge.ts)가 모든 속성을 `comb`/`unreg`로 보고, 제출이 언제나 422로 끝난다.
- 이 칸들은 지금 rules `DdlExtra`(packages/rules/src/ddl.ts 32줄 — ‘model-doc에 아직 없는 칸’)에만 있다. F-498(406c 보고)도 같은 종류의 빈칸을 모았다: RelationSnap.xg · pm · EntitySnap.ix · AttrSnap.term · EntityRef.ver.
- 고칠 곳(packages/model-doc)은 공동 편집 역할의 쓰기 범위다. 602(BE)는 손댈 수 없다.

## 선택지
1. **별도 공동 편집 작업 T-P2-602m**: model-doc 선택 칸 + 스냅샷 내보내기 + 표준 표시 쓰기 함수 + F-498을 함께 처리한다. 602는 그 칸을 읽기만 한다. ← 채택
2. 602 안에서 DB에 따로 둔 표시 표로 보충: 두 곳에 저장하게 되고, §13 ‘문서가 원본’과 어긋난다.
3. 표준 검사를 제출 관문에서 빼기: 사양(확정 신청 = 표준 판정 통과)을 낮춘다.

## 결정
- **①을 채택**한다. 602에서 바꿀 것은 없다.
- 다음 셋을 함께 결정한다.
  - stdJudged=false → 503(계약 우선).
  - F-505 경로에 ver가 없으면 404.
  - F-506은 손대지 않는다.
- 602 실제 collab 연동 통합 시험은 602c 병합 뒤 리뷰 · 수정 회차에서 돌린다. 표준 표시가 들어간 제출 성공 사례는 602m 병합 뒤 602 수정 회차(또는 604)에서 확인한다.
- 칸은 모두 **선택 칸**이다. 값이 없으면 스냅샷에 나오지 않으므로, 기존 확정본의 정규화 해시가 바뀌지 않는다. SCHEMA_VER는 올리지 않는다(F-417 선례).
- 602m은 602c가 끝난 뒤 시작한다(둘 다 packages/model-doc를 건드림 — protocol.ts와 schema.ts · snapshot.ts는 달라도 index.ts · 시험이 겹칠 수 있음).

## 되돌리기
- 선택 칸 추가뿐이라 칸을 지우고 rules DdlExtra 입력으로 돌아가면 된다. 데이터를 지우는 변경은 없다.
