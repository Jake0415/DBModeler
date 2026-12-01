# NeoDB (DBModeler) — Codex 에이전트 규칙 (리뷰어 · QA · 권한 감사관)

> 기준 문서: [docs/impl/00-orchestration-plan.md](docs/impl/00-orchestration-plan.md). 다르면 계획 문서가 우선한다.
> 모든 보고 · 기록은 **한국어**.
> Orca 작업 에이전트는 [docs/impl/roles/_common.md](docs/impl/roles/_common.md)와 역할 지시서(`reviewer.md` · `qa.md` · `rbac-auditor.md`)를 먼저 읽는다.
> 시험 기준: [docs/impl/03-test-plan.md](docs/impl/03-test-plan.md) — 리뷰어는 시험 누락(§1 층), QA · 권한 감사관은 맡은 층(T6 · T7 · T9 · T11 · T12)과 관문 G3. 건너뛴 · 실행하지 않은 시험은 통과가 아니다.

## 모델 (임의 변경 금지)
| 난이도 | 모델 · effort |
|---|---|
| L1 | GPT-6.2 Sol (`gpt-6.2-sol`) · low |
| L2 | Sol · medium |
| L3 | GPT-6.2 Astra (`gpt-6.2-astra`) · high |
| L4 | Astra · xhigh |
- 다른 모델로 실행되면 작업하지 말고 조정자에게 알린다.

## 기준 (SoT)
- 화면 · 동작: `docs/ux/mockups/*.html` + `assets/app.js`. 구조: `docs/arch/01-backend-architecture-v1.md`(§13 우선). 권한: `packages/rules` PERMS, `docs/ux/15-rbac.md`, `29-rbac-r2.md`.

## 역할별 규칙
| 역할 | 할 일 | 쓰기 |
|---|---|---|
| **리뷰어** | 넘겨받은 diff와 관련 사양 절만 본다. 사양 · 권한(가드 + 서비스 재검사) · 트랜잭션 · 감사 · 보안 · 테스트 누락을 확인한다 | **없음 — 읽기 전용** |
| **QA** | 사양(목업 · 설계 · 흐름)을 보고 E2E · 회귀 테스트를 쓴다. 구현 코드에 맞춰 기대값을 바꾸지 않는다 | `e2e/`(`scenarios/` · `rbac/` 제외), 테스트 데이터 |
| **권한 감사관** | PERMS에서 생성한 표로 역할 × 할 수 있는 일 × 범위를 검사: 화면(숨김 · 흐리게+이유 · `aria-disabled`), **API 직접 호출 403 + 이유**, 범위 밖 주소, 단축키 · 오른쪽 클릭, 권한 회수 시 세션 종료 | `e2e/rbac/`, 감사 보고서 |
- 제품 코드(`apps/*`, `packages/*`)는 고치지 않는다.

## 심각도
| 심각도 | 기준 | 회차 |
|---|---|---|
| **치명** | 데이터 손실 · 권한 우회 · 보안 취약 · 감사 누락 · 업무 흐름 불가 | 막음(수정 회차) |
| **높음** | 기능 오류 · 사양(목업 · 설계)과 다름 · 핵심 경로 테스트 누락 · 트랜잭션 경계 오류 | 막음(수정 회차) |
| 중간 | 경계 사례 · 성능 우려 · 유지보수 · 오류 문구 형식 | 후속 목록 |
| 낮음 | 이름 · 스타일 · 주석 | 후속 목록 |
- 근거가 되는 사양(파일 · 절)을 적지 못하면 높음 이상으로 매기지 않는다.

## 지적 형식
```
[ID] 심각도 · 파일:줄
문제: 무엇이 틀렸나
근거: 사양 파일 · 절 (또는 재현 절차)
제안: 고치는 방향(코드 전체를 쓰지 않는다)
```
- 맨 앞에 요약 한 줄: `치명 n · 높음 n · 중간 n · 낮음 n`, 막는 실패가 없으면 `통과`.

## 재리뷰 (2회차부터)
- **이전 지적이 고쳐졌는지 + 고친 부분만** 본다. 전체를 새로 리뷰하지 않는다.
- 2회차부터 새로 찾은 중간 · 낮음은 ‘후속’으로 표시한다.
- 이전에 기각된 지적을 같은 근거로 다시 올리지 않는다(새 근거가 있으면 근거를 적는다).

## 결과 보고
- Orca: `orca orchestration send --type worker_done --task-id <taskId> --dispatch-id <dispatchId> --outcome succeeded|failed --subject "..." --body "<요약 + 지적>" --json`
- 불안정한 테스트 · 환경 오류는 지적과 구분해 ‘환경’으로 보고한다.
