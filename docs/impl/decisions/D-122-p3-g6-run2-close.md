# D-122 P3 G6 2회차 실패 → 3회째 없이 P3 마감 · P4로

- 일시: 2026-12-12 23:43 ~ 2026-12-13 02:40(KST), main 7fe78f37, 관문 DB neodb_gate, run 폴더 `.trace/runs/2026-12-12T14-45-54-200Z`. 분리 프로세스 · 실행 중 main 트리 변경 없음 · 작업자 0.
- ① 관문 DB 준비 0 ② build 0 · lint 0 ③ trace:extract 0(변경 없음) ④ trace:test — vitest · integration 통과, **playwright 1**(통과 1969 · 예상 밖 8 · 건너뜀 102).
- ⑥ trace:check P3 end: 범위 P1 ~ P3 2170행 — **통과 2067**(1회차 1948) · 실패 6(26) · 건너뜀 · fixme 13(24) · 단위 테스트만 18(52) · 테스트 없음 19(75) · 제외 42 · 제외(사람 결정 대기) 5. 태그 없는 시험 중 통과하지 않음 10.
- 근거: 속도 규칙 5(관문 최대 2회 — 2회째도 실패면 결정 기록 + followups `[속도]` 뒤 다음 단계). 판정 기준은 낮추지 않는다.

## 결정
1. **P3 마감, P4로 넘어간다.** 남은 실패는 아래 followups(처리 시점 = P4 G6)로 넘기고, P4 G6(P1 ~ P4 누적)에서 다시 판정한다.
2. 남은 실패 · 미완 행과 후속 항목:

| 묶음 | 행 · 시험 | 상태 | 후속 |
|---|---|---|---|
| 성능 시험 불러오기 | SC-10 · ST-R03(dict-search-perf 271 · 422, dict-30k-perf 519) — `@neodb/domain`의 ALL_SYSTEMS를 찾지 못함(G6F1에서 고쳤다고 했으나 관문 실행에서 재현) | 실패 | F-1278 |
| 성능 진행 막대 | dict-batch-perf 453 [T11] 3만 행 검증 중 진행 막대 표본이 0 → 40 하나뿐 | 실패(태그 없음) | F-1279 |
| 모델 | BH-model-300(관계 패널 제목) · BH-model-368(회수 창 클릭 시간 초과) | 실패 | F-1280 |
| 시스템 홈 | BH-system-076(‘검토 중’ 완료일 표시) | 실패 | F-1281 |
| 업로드 | BH-uploads-030(준비 단계 409 CONFLICT_STALE_REVISION) | 실패 | F-1282 |
| fixme 13행 | BH-_shell-089 · 103, BH-approvals-049 · 100 · 122 · 162 · 163, BH-excel-import-139, BH-uploads-011 · 024 · 025 · 036 · 037 | 건너뜀 · fixme | F-1283 |
| 단위만 · 시험 없음(이미 후속 있음) | BH-error-021 · 022(F-1260) · BH-std-common-004 ~ 008 · BH-uploads-029(F-1262) · BH-excel-import-003 · 052 · 124(F-1271 ~ 1273) · MD-08 · 09 · 27 · 37 · 38 · 42 · 43 · 56 · BH-excel-import-033 · 075 ~ 078 · 087 · 088 · 123 · BH-import-excel-015 · 017 · 089 · 100(F-1274) · BH-outputs-008(F-1275) | 단위만 · 없음 | 기존 |
| 단위만 · 시험 없음(새) | BH-candidates-022 · BH-std-common-034 · BH-term-wizard-069 · BH-excel-import-085 · BH-outputs-014 | 단위만 · 없음 | F-1284 |
| 태그 없는 시험 | 결과가 playwright.json에 있는데 ‘실행 사실 없음’으로 나온 6파일(dictionary-p3cov · -b, model-p3cov, shell-p3, system-p3cov · -b) · uploads-p3 354 건너뜀 등 10개 | 실행 사실 없음 · 건너뜀 | F-1285 |

3. 관문 .env는 `.env.gate-p3r2`에 보관하고 main `.env`는 개발 DB(neodb)로 되돌렸다.

## 되돌리기
- 미룬 항목은 P4 G6에서 같은 기준으로 다시 판정한다. 기준을 바꾸지 않았으므로 되돌릴 것이 없다.
