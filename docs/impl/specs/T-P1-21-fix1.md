역할: qa
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, AGENTS.md, docs/impl/03-test-plan.md §0-7 · §0-8 · §1(T7) · §2(G6) · §4(계정 표 · 초기화)
작업: T-P1-21 수정 1 — 리뷰(Sol medium) 높음 고치기
난이도: L2
모델 · effort: Opus 5.5(claude-opus-5-5) · medium   회차: 수정 1
worktree: 기존 t-p1-21(브랜치 Jake0415/t-p1-21) 그대로 — 새로 만들지 않음. .env · DB는 이미 배정됨.
원 지시서: docs/impl/specs/T-P1-21.md (범위 · 금지 · 자체 검사 · 완료 보고 형식 그대로)

할 일:
- 아래 리뷰의 **높음**을 모두 고친다 — 시험이 행 문장을 실제로 증명하도록(거짓 통과 제거). 기대는 목업 · behaviors 사양 기준.
- **중간은 고치지 않는다**(조정자가 followups로 보냄). 단 높음을 고치며 같은 줄이 자연히 바뀌는 것은 괜찮다.
- 고친 뒤 기대와 구현이 달라 새로 실패하는 시험은 실패로 두고 보고(앱 코드 고치지 않음).
- **배정 변경(D-027)**: BH-login-004(SSO 실패 오류 ID) · BH-login-029(비밀번호 90일 기한)는 P4 ‘P4:SSO · 메일 · 기한 만료’로 옮긴다 → 두 시험을 `test.fixme(true, "P4:SSO · 메일 · 기한 만료 — D-027")` 형태(이유에 단계 · 묶음 · D-027)로 바꾼다. BH-login-019 020 023 024 025 026 027(P4) · 038(P2 T-P2-205)도 D-027로 옮김 — 시험 만들지 않음.
- BH-login-002(판 정보)와 BH-login-011(잠김 감사 문구) 실패 시험은 **그대로 실패로 둔다** — FE T-P1-26 · BE T-P1-27이 고친다(병합 순서는 조정자가 맞춤).
- 질문 답: playwright.config.ts의 DB_RESET_DIRS에 `behaviors`를 더한다(잠금 · 비밀번호 등 계정 상태를 바꾸는 시험이 있어 DB 직렬 프로젝트로). 이 줄만 바꾼다.
- 자체 검사: 원 지시서대로 + vitest는 `--exclude scripts/test/release-bundle.test.ts`(조정자 지시, 보고에 적음) + 바꾼 시험 파일 `npx playwright test <파일>`.
- 완료 보고: 지적별 처리(고침 · 반박+근거) · 시험 결과(통과 · 실패+원인) · 커밋 해시.

## 리뷰 결과 원문(r121)
치명 0 · 높음 4 · 중간 7 · 낮음 0

`f30a787..0bbc30f`의 변경은 `e2e/behaviors/login.spec.ts` 한 파일입니다. 추적 행, 목업, 수집기, DB 초기화 설정을 정적으로 대조했습니다. 파일 수정과 테스트 실행은 하지 않았습니다. Orca 런타임이 `EPERM`으로 연결을 거부해 `worker_done`은 전달되지 않았습니다.

### 높음

- **[TP121-01] 높음 · [login.spec.ts:203](e2e/behaviors/login.spec.ts:203)** / 문제: 목적지 URL만 확인하므로 보관한 편집 내용이 사라져도 통과합니다. / 근거: `requirements.json:28976`, BH-login-018. / 제안: 만료 전에 편집한 값을 만들고 재로그인 후 복원된 값과 편집 재개를 확인합니다.
- **[TP121-02] 높음 · [login.spec.ts:230](e2e/behaviors/login.spec.ts:230)** / 문제: 직전 시험에서 같은 계정으로 로그인한 기록이 2초 범위에 들면, 이번 로그인에서 마지막 접속 시각을 갱신하거나 새 세션을 만들지 않아도 통과할 수 있습니다. / 근거: `requirements.json:28956`, BH-login-017. / 제안: 로그인 전후의 마지막 접속 시각과 세션 ID를 비교합니다.
- **[TP121-03] 높음 · [login.spec.ts:383](e2e/behaviors/login.spec.ts:383)** / 문제: 계정 중지는 검증하지만, 변경 폼이 열린 사이 임시 비밀번호를 재발급한 경우가 빠졌습니다. / 근거: `requirements.json:29267`, BH-login-034, `login.html:101`. / 제안: 재발급 후 변경 폼이 닫히고 로그인 폼과 오류가 표시되는지 확인합니다.
- **[TP121-04] 높음 · [login.spec.ts:203](e2e/behaviors/login.spec.ts:203)** 
… (truncated)
