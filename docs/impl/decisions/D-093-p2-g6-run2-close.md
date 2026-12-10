# D-093 — P2 G6 2회차 결과 · P2 마감 → P3 (2026-12-10, 조정자 · 위임 모드)

## 실행
- 2026-12-10 13:33 ~ 15:54(KST), main 30548326, 관문 DB neodb_gate. run 폴더 `.trace/runs/2026-12-10T04-45-55-138Z`. 분리 프로세스(Start-Process Git bash)로 실행, 실행 중 main 트리 변경 없음(작업자 0).
- ① 준비 · ② build · lint · ③ trace:extract — 모두 0. ③이 requirements.json을 바꿈(D-091 P3 배정 반영) → 커밋 30548326 뒤 ④.
- ④ trace:test(러너 종료 코드: vitest 1 · integration 0 · playwright 1)
  - vitest: 347 파일 · 6675 중 실패 2(`scripts/test/states-gen.test.ts` 160 · 199줄). 1회차 시간 초과 14건 · login 멈춤은 사라짐(G6F32 · G6F33).
  - 통합: 68 파일 · 936 모두 통과.
  - Playwright: 예상대로 1214 · 건너뜀 109 · 예상 밖 63(실패 61 · 시간 초과 2), 6078초. 1회차 예상 밖 147 → 63.
- ⑤ 판정: **실패**. ⑥ `trace:check --phase P2 --gate end --report` — P1 ~ P2 1331행: 통과 1072 · 실패 70 · 건너뜀 · fixme 25 · 단위만 22 · 시험 없음 123 · 제외 19, 태그 없는 시험 실패 2 → coverage.md 커밋. 실행 요약 `test-runs/20261210-1345_P2-G6_수정1`.
- `changedDuringRun: true`는 git 무시 경로 `infra/data/pg`(개발 DB 데이터 파일 50개 — 시험이 DB에 쓴 것)만 잡힌 도구 결함. 입력 · 커밋 변경 없음(F-831).

## 남은 실패 묶음
| 묶음 | 수 | 첫 오류 | 처리 |
|---|---|---|---|
| behaviors/approvals-g6b11 · g6b11-b | 32 | 대부분 `locator.fill` 15초 시간 초과(하나의 원인 의심) | T-P3-023(fe) · F-832 |
| behaviors/model-g6b02 · g6b03 · g6b06 | 17 | 행별 단언(084 · 079 · 102 · 099 · 108 · 137 · 141 · 157 · 토스트 · 머리) + beforeAll 시간 초과 2 | T-P3-024(fe, 017 뒤 같은 줄) · F-833 |
| scenarios s02 · s03 · s04 · s06 · s18 · s19 · s25 | 7 (+ 뒤따라 건너뜀 26) | 문구 · URL · 숨김 단언 | T-P3-025(qa 분류 → 제품 결함은 ask) · F-834 |
| behaviors system-g6b12 · shell · req-g6b16-c · std-import-g6b14-b | 6 | 문서 번호 · 담당 후보 · 로그인 화면 등 | T-P3-025 · F-834 |
| perf/dict-search-perf | 2 | `@neodb/domain`에 `ALL_SYSTEMS` 내보내기 없음(가져오기 오류) | T-P3-025 · F-835 |
| vitest states-gen | 2 | ③이 P3 배정 세 상태를 P3로 바꿔 생성물 · 시험 기대가 어긋남 | T-P3-025 · F-836 |
| 추적 행 시험 없음 123 · 단위만 22 | 145 | — | T-P3-026(qa) · F-837 |

## 판정
- **G6 2회차 = 실패 → 속도 규칙 5에 따라 3회째 없이 P2 마감, P3로 넘어간다.** 판정 기준은 낮추지 않는다 — 남은 실패는 followups `[속도]`(원래 심각도 · 처리 시점 P3)로 올리고, 고치는 작업(T-P3-023 ~ 026)을 P3 첫 묶음과 함께 돌린 뒤 **P3 끝 G6(P1 ~ P3 누적)에서 다시 판정**한다.
- P3 작업 나눔 · 확인 항목 결정은 [D-092](D-092-p3-start.md).

## 되돌리기
- 없음(실행 기록). 남은 실패 항목은 followups F-831 ~ F-837로 추적.
