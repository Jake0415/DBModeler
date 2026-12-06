# D-025 — T-P1-20 수정 5 뒤 결정(채택 · 배정 데이터 정정)

| 항목 | 내용 |
|---|---|
| 작업 | T-P1-20 test:record 뒤 단계 배정 fixme 보류(D-022) |
| 기준 문서 | D-022(덧붙임 1 · 2) · CLAUDE.md ‘속도 규칙’ ② · 03-test-plan §2 G1 |
| 날짜 | 2026-12-07 |
| 결정 방식 | 위임 모드 · 속도 규칙(수정 5 중인 작업은 이번 회차 결과로 바로 결정) — 조정자 결정, 사람은 사후 검토 |

## 상황
- 수정 5(9135206 · 902a31b): 자체 검사 통과(scripts vitest 1071 · tsc · lint 0). trace-lib · trace-extract · trace-check는 main과 같음.
- G1 판정 실패: 통과 2532 · 실패 0 · **건너뜀 3** · 보류 72. 건너뜀 3 = MS-mypage-1 ~ 3. 원인은 코드가 아니라 배정 데이터 — `assign.json` screens.mypage.html이 phase P4인데 tasks에 `P3:알림`(단계가 다른 묶음)이 섞여 덧붙임 2대로 보류하지 않음(안전한 쪽으로 맞게 판정).
- 세 상태(프로필 · 내 신청 · 알림 설정)는 모두 다중 역할 계정(@tmulti)이 필요하고, 시험 주석도 ‘P4 배정’.

## 결정
- **채택**: 브랜치를 병합한다. 도구는 결정 기준(D-022)대로 동작한다.
- **배정 데이터 정정(조정자 범위 docs/impl/trace)**: 병합 뒤 main에서 `assign.json` rows에 MS-mypage-1 ~ 3을 `{"phase":"P4","tasks":["P4:위임 · 조회 범위 · 감리"]}`로 명시하고 `trace:extract`로 추적표를 다시 만든다. 기준을 낮추는 것이 아니라 화면 배정(P4)을 행 단위로 분명히 한 것.
- G1 ‘통과’는 P1 끝 관문(G6)에서 main 기준 trace:test · test:record로 확인한다. 거기서 건너뜀이 남으면 관문 실패로 다룬다.
- 남은 지적: TP120-05 = F-255([속도], P6). 재리뷰 새 지적 없음.

## 되돌리기
- 보류 판정 자체를 끄려면 `NEODB_RECORD_STRICT_SKIP=1`(D-022). 배정 정정은 assign.json 세 행을 지우고 trace:extract.
