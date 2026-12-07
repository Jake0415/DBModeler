역할: qa
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, AGENTS.md, docs/impl/03-test-plan.md §0-7 · §0-8 · §1(T7) · §2(G6) · §4(계정 표 · 초기화)
작업: T-P1-22 수정 1 — 리뷰(Sol medium) 높음 고치기
난이도: L2
모델 · effort: Opus 5.5(claude-opus-5-5) · medium   회차: 수정 1
worktree: 기존 t-p1-22(브랜치 Jake0415/t-p1-22) 그대로 — 새로 만들지 않음. .env · DB는 이미 배정됨.
원 지시서: docs/impl/specs/T-P1-22.md (범위 · 금지 · 자체 검사 · 완료 보고 형식 그대로)

할 일:
- 아래 리뷰의 **높음**을 모두 고친다 — 시험이 행 문장을 실제로 증명하도록(거짓 통과 제거). 기대는 목업 · behaviors 사양 기준.
- **중간은 고치지 않는다**(조정자가 followups로 보냄). 단 높음을 고치며 같은 줄이 자연히 바뀌는 것은 괜찮다.
- 고친 뒤 기대와 구현이 달라 새로 실패하는 시험은 실패로 두고 보고(앱 코드 고치지 않음).
- BH-error-001(판 정보 꼬리) 실패 시험은 **그대로 실패로 둔다** — FE T-P1-26이 고친다. BH-error-003 · 018의 다른 화면 · 단계 부분은 그 행(BH-mypage-021 · 공동 편집)에서 확인 — 이번 범위 아님.
- 자체 검사: 원 지시서대로 + vitest는 `--exclude scripts/test/release-bundle.test.ts`(조정자 지시, 보고에 적음) + 바꾼 시험 파일 `npx playwright test <파일>`.
- 완료 보고: 지적별 처리(고침 · 반박+근거) · 시험 결과(통과 · 실패+원인) · 커밋 해시.

## 리뷰 결과 원문(r122)
치명 0 · 높음 4 · 중간 3 · 낮음 0

`f30a787..b3413ee`의 변경은 `e2e/behaviors/error.spec.ts` 한 파일입니다. 시험 15개의 제목은 모두 `[ID]`를 포함한 문자열 리터럴로, 정적 수집과 Playwright 결과에서 인식할 수 있는 형태입니다. BH-error-001은 지시대로 지적에서 제외했습니다. 시험을 실행하거나 파일을 수정하지 않았습니다.

Orca `worker_done` 전송은 샌드박스의 런타임 접근 거부(`EPERM`)로 조정자에게 전달되지 않았습니다.

**[TP122-01] 높음 · [e2e/behaviors/error.spec.ts:101](e2e/behaviors/error.spec.ts:101)**  
**문제** 마이페이지 주소와 툴팁이 맞으면 역할 변경 요청 창이 열리지 않거나 입력값이 비어도 통과합니다.  
**근거** `behaviors/error.json` BH-error-003, `mockups/mypage.html` 119·208–209행.  
**제안** 이동 직후 요청 창이 보이고 역할이 `Admin`, 요청 사유가 `설정 화면 사용 필요`로 채워졌는지 확인합니다.

**[TP122-02] 높음 · [e2e/behaviors/error.spec.ts:140](e2e/behaviors/error.spec.ts:140)**  
**문제** 전체 검색을 사용할 수 있어도 홈으로 이동하면 통과합니다. 검색창이 열리는 분기도 첫 번째 입력의 값만 검사해 결과가 표시되지 않는 회귀를 놓칩니다.  
**근거** `requirements.json` 22332–22338행의 BH-error-008, `mockups/assets/app.js` 2915–2940행.  
**제안** 검색을 사용할 수 있는 경우와 없는 경우를 각각 준비합니다. 검색이 가능한 경우에는 이름이 `전체 검색`인 창과 입력값, 결과 또는 검색 결과 없음 메시지를 확인합니다.

**[TP122-03] 높음 · [e2e/behaviors/error.spec.ts:153](e2e/behaviors/error.spec.ts
… (truncated)
