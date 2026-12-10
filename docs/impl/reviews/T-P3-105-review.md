# T-P3-105 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, d3e522d5..856e4607)
- 치명 0 · 높음 5 · 중간 3 · 낮음 0 · outcome failed(정적 리뷰)
- TP3105-01 높음 · ReviewStep.tsx:242 · ReviewDialogs.tsx:254 — 응답의 skipped를 버려, 서버가 건너뛴 행도 찾아 바꾸기 대상에 들어가고 성공으로 보인다(dict-batch.openapi.json:1405, BH-107 · 110).
- TP3105-02 높음 · ReviewStep.tsx:259 — 1,000행씩 저장하다 뒤 요청이 실패하면, 앞에서 저장된 행의 되돌리기 기록이 없다(07 E3, BH-099 · 110).
- TP3105-03 높음 · ReviewStep.tsx:411 — 사용 중지 사유를 타이머로 저장해, 곧바로 떠나면 입력이 사라지고 겹친 요청은 If-Match 충돌이 난다(BH-090).
- TP3105-04 높음 · ReviewStep.tsx:55 — 가상화는 36px 고정인데 실제 행은 밀도에 따라 32 · 44px라, 스크롤과 키보드 위치가 어긋난다(디자인 가이드 §6.4).
- TP3105-05 높음 · ReviewStep.tsx:114 · ReviewDialogs.tsx:231 — 페이지 조회 실패를 완료로 처리한다. 로딩 중 찾아 바꾸기는 이전 미리보기를 다시 쓴다(BH-101 · 102).
- TP3105-06 중간 · ReviewStep.tsx:818 — 서식 있는 붙여넣기가 편집 셀 DOM에 들어간다.
- TP3105-07 중간 · ReviewStep.tsx:229 — 모든 403을 알림으로 처리해, SESSION_PASSWORD_CHANGE_REQUIRED가 공통 경로를 건너뛴다.
- TP3105-08 중간 · excel-import-review.test.ts:553 — BH-109 Enter 시험이 회귀를 잡지 못한다.
- 조정자 판정: 높음 5건은 막는 실패 → 수정 1. 06 ~ 08은 F-1059 ~ F-1061.

## 재리뷰 1 (gpt-6.2-sol · medium)
- 치명 0 · 높음 2 · outcome failed(정적 리뷰)
- 이전 지적: 01 · 02 · 04 · 05 고쳐짐, 03 남음(R1-02)
- TP3105-R1-01 높음 · ReviewStep.tsx:356 — [되돌리기]를 연달아 누르면 같은 작업을 두 번 보내고 앞선 작업의 기록까지 지울 수 있다.
- TP3105-R1-02 높음 · ReviewStep.tsx:274 — 사유 저장 응답이 늦게 오면, [파일 바꾸기]로 비운 묶음을 다시 설정한다(03 남음).
- followup 후보: 같은 행 수 범위 교체 · 버전만 바뀌는 경우의 미리보기 무효화 시험 → F-1074
- 조정자 판정: 높음 2 → 수정 2(지시서 specs/T-P3-105-fix2.md).

## 재리뷰 2 (gpt-6.2-sol · medium)
- 치명 0 · 높음 1 · outcome failed
- 이전 지적: R1-01 · R1-02 고쳐짐
- TP3105-R2-01 높음 · ReviewStep.tsx:364 — 토스트에서 A의 [실행 취소]를 눌렀을 때 저장 대기 중인 B가 먼저 끝나면 큐가 B를 되돌린다(E3 작업별 취소 — 수정 2 큐의 회귀).
- 조정자 판정: 막는 실패 → 수정 3(high).
