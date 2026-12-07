# D-039 — T-P2-204 채택(수정 5회 뒤) · 신청 값(after) 모양 맞춤은 204b · 신청 시 형식 검사는 203b

| 항목 | 내용 |
|---|---|
| 작업 | T-P2-204(사전 신청 화면) · T-P2-202b · T-P2-203 · T-P2-203b |
| 기준 문서 | CLAUDE.md 회차 규칙(5회 뒤 조정자 결정) · 속도 규칙 1 · apps/api/src/approvals/apply.sql.ts FIELDS(39 ~ 47줄) · dict-check.ctx.ts toCheckItem |
| 날짜 | 2026-12-08 |
| 결정 방식 | 위임 모드(2026-12-06 사용자 지시): 조정자가 추천안으로 결정, 사람은 사후 검토 |

## 문제
- 204는 수정 5회를 다 썼고 재리뷰 5(Sol high)는 통과(막는 실패 0).
- 202b 병합 정리 때 작업자가 ‘204 화면이 신청 after를 계약 모양으로 보내는지 확인 필요’라고 남겼다. 조정자가 확인한 결과 **모양이 다르다**:
  - 반영(pickAfter FIELDS)은 `synonyms` · `forbidden` = 문자열 배열, `isFormat` = boolean, 도메인은 `dataType · length · scale · personal · protectLevel …` 칸을 기대한다.
  - 204(submit.ts FIELD_KEY · VAL_KEY · afterOf)는 모든 값을 문자열로 보내고, `형식단어 → fmt` · `보안 속성 → security` · `도메인그룹 → group`처럼 서버에 없는 칸 이름을 쓴다.
  - 결과: 이음동의어 · 금칙어가 있는 신청은 **마지막 승인 때 반영 재검사(pickAfter problems)로 실패**하고, 신청 검사(toCheckItem)는 그 칸을 조용히 건너뛴다.
- 계약(approvals.openapi.json DictRequestItem.after)은 `additionalProperties: true`라 어느 쪽도 계약 위반이 아니다 — 신청 시점에 형식을 검사하는 곳이 없다.

## 선택지
| 안 | 장점 | 단점 |
|---|---|---|
| ① 204 채택 · 모양 맞춤은 새 작업 204b(FE) + 신청 시 형식 검사는 203b(BE)에 추가 | 리뷰 통과한 화면을 묶어 두지 않음 · 고칠 곳이 FE · BE로 나뉘어 동시 진행 | 204b 병합 전까지 main에서 일부 신청이 승인 단계에서 실패 |
| ② 204 보류 후 수정 6 | 한 번에 맞춤 | 회차 규칙 초과 · BE 검사 공백은 그대로 |
| ③ 서버가 문자열도 받게 완화 | FE 수정 없음 | 칸 이름이 다른 것(fmt · security)은 못 고침 · 형식 기준이 흐려짐 |

## 결정과 이유
- **①**. 204는 리뷰를 통과했고 남은 문제는 FE · BE 경계의 통합 문제(TP2204-03 실제 API E2E에서 잡을 몫)다.
- **T-P2-204b(FE, 처음 회차 · Opus medium)**: 신청 본문 after를 반영 FIELDS · toCheckItem과 같은 칸 이름 · 형식으로 만든다(배열 · boolean · 숫자). 서버에 대응 칸이 없는 폼 값은 보내지 않고 조정자에게 묻는다. 실제 API E2E(TP2204-03 — 신청 → DA 승인 → 마지막 승인 → 사전 반영 값 확인) 포함.
- **T-P2-203b(BE)에 추가**: approvalsCreate가 항목마다 `pickAfter` 문제(형식이 틀린 칸)를 보면 `400 VALIDATION_FORMAT`(field = `items[i].after.<칸>`)으로 막는다 — 마지막 승인까지 가서 실패하지 않게.
- 계약 after를 종류별 스키마로 좁히는 일은 followups F-387(다음 approvals 계약 작업).

## 영향 범위
- 204 병합 뒤 ~ 204b 병합 전: 이음동의어 · 금칙어 · 형식단어 · 도메인 속성을 고친 신청은 승인 단계에서 409(recheck)로 실패할 수 있다(개발 main만, 데이터 손상 없음 — 반영이 전부 롤백).
- 되돌리기: 해당 없음(기능 추가 · 검사 강화).

## 사후 검토
- 응답: (사후 검토 대기)
