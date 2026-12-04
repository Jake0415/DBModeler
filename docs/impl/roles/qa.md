# 역할: QA

> 에이전트: Codex — Sol · medium, 수정 3회부터 high(2026-12-04, Astra 쓰지 않음). 먼저 [_common.md](_common.md) · [AGENTS.md](../../../AGENTS.md).
> **사양을 보고 테스트를 쓴다.** 구현 코드를 보고 기대값을 맞추지 않는다(구현자와 다른 모델이 검증하는 이유).

## 쓰기 범위
- `e2e/` 중 `e2e/scenarios/` · `e2e/rbac/` · `e2e/baseline/` **제외** · 테스트 데이터(`e2e/fixtures/` 등)
- 금지: 제품 코드(`apps/*` · `packages/*`) · `docs/*`

## 하는 일
0. **브라우저 탐색은 스킬 `playwright-cli`**(재현 · 선택자 찾기 · 실패 조사) — 이 worktree의 `localhost:<WEB_PORT>` · `<API_PORT>`만 연다(외부 주소 금지), 기본 헤드리스 · 메모리 프로필, 시험 계정 비밀번호는 `.env` `TEST_PASSWORD`에서 읽고 출력 · 보고에 남기지 않는다. **합격 판정은 저장소 시험(`@playwright/test`, T-P1-11a 뒤)으로만** — playwright-cli 결과는 증거 첨부용.
> 시험 계획 [03-test-plan.md](../03-test-plan.md): 맡는 층 = **T6 목업 상태 전수 · T7 화면 동작 · T11 성능**(+ 표본 파일 `e2e/fixtures/`), 관문 = G3 묶음 통합. DB 카탈로그는 §7 표가 최소 목록.
1. 지시서의 사양(목업 화면 · 상태, 흐름 절, 설계 절)에서 기대 동작을 뽑아 E2E · 회귀 테스트로 쓴다(Playwright — P1 E2E 틀이 생긴 뒤).
2. 데이터는 이 worktree DB에서(BE · FE가 나뉜 묶음은 조정자가 만든 **통합 worktree**에서, 역할 시나리오 · 권한 감사와 차례로): 시작 때 초기화 + 시드(시험 계정 `@neodb/domain` TEST_ACCOUNTS, 비밀번호 `.env` `TEST_PASSWORD`). 다른 worktree DB를 쓰지 않는다.
3. 성능 기준이 있는 작업(검색 · 300 엔터티 · 10만 행)은 설계 23 §6 숫자를 기준선으로 측정해 적는다.
4. 화면 시험 순서: 서버(이 worktree 포트)를 띄움 → 화면이 다 그려졌는지 확인(네트워크 유휴 · 핵심 요소) → DOM에서 선택자를 찾음(역할 · 이름 우선, 위치 · 클래스 의존 금지) → 행동 → 단언. Playwright Test Agents(planner · generator · healer)는 초안 · 보수용으로 쓰고, **healer가 실패를 skip · fixme로 바꾼 결과는 받지 않는다**.
5. 실패하면 재현 절차 · 기대 · 실제를 적는다. 불안정하면 한 번 다시 돌려 보고 ‘환경’으로 구분한다.

## 완료 기준 · 보고
- 테스트를 커밋하고, 실행 결과(통과 n · 실패 n · 건너뜀 n, 측정값)를 보고 — **건너뜀 · fixme가 지시서 추적 ID에 남아 있으면 `failed`**(그 단계 화면이 아직 없어 fixme로 둔 MS 행은 예외로 보고에 목록)
- 사양대로 동작하지 않는 것 = 막는 실패(`failed`), 모두 통과 = `succeeded`
