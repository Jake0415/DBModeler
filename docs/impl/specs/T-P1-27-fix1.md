역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, AGENTS.md
작업: T-P1-27 수정 1 — 리뷰 높음 고치기
난이도: L2
모델 · effort: Opus 5.5(claude-opus-5-5) · medium   회차: 수정 1
worktree: 기존 t-p1-27 그대로. 원 지시서: docs/impl/specs/T-P1-27.md(범위 · 금지 · 자체 검사 · 보고 형식 그대로)

할 일:
- TP127-01: AuthController(또는 잠김 처리 서비스) **단위 시험**에 `[BH-login-011]` 잠김 사례를 더해 감사 호출의 act ‘계정 잠김’ · why ‘비밀번호 5회 실패’ · target을 검증한다. RED(기대를 먼저 넣고 옛 문구로 실패 확인) → GREEN 증거를 보고.
- 중간은 고치지 않는다(followups). 자체 검사: 원 지시서대로(vitest는 --exclude scripts/test/release-bundle.test.ts). 완료 보고: 지적별 처리 · 시험 결과 · 커밋 해시.

## 리뷰 결과 원문
치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP127-01] 높음 · [audit-list.test.ts:221]**  
문제 — 통합 시험은 잠김 감사의 `act`·`why`·`target`을 검증하지만, 단위 시험은 새 `act`의 분류만 확인합니다.  
근거 — [T-P1-27 지시서 3항]은 잠김 감사의 `act`·`why`에 대한 단위·통합 RED→GREEN을 요구합니다.  
제안 — 기존 `AuthController` 단위 시험에 `[BH-login-011]` 잠김 사례를 추가해 감사 호출의 `act`와 `why`를 검증하고 RED→GREEN 결과를 남깁니다.

**[TP127-02] 중간 · [audit-list.test.ts:219]**  
문제 — 옛 `로그인 잠김` 기록은 역할·권한 칩과 필터에 계속 포함되지만, 변경 후 시험은 이 호환성을 검증하지 않습니다.  
근거 — [kinds.ts]는 새·옛 문구를 모두 `role`로 매핑합니다.  
제안 — 옛 문구에 대한 `kindOfAct` 및 `actsOfKind` 단언을 복원합니다.

`8b4d194..6e30bde`의 변경 파일 5개를 정적 검토했습니다. 잠김 감사 문구와 대상은 목업과 일치합니다. 실패 횟수 갱신과 감사 삽입은 같은 트랜잭션에서 처리되며, 갱신에 성공한 요청마다 감사 한 건을 남깁니다. F-271의 잠금 연장 기록과 행위자·IP·시각·거절 결과도 유지됩니다. 범위 밖 변경, 비밀 값, 홈 경로는 발견되지 않았습니다. `git diff --check`는 통과했고 시험은 재실행하지 않았습니다.

Orca 런타임이 샌드박스 연결을 거부해(`EPERM`) `worker_done`을 전송하지 못했습니다.
