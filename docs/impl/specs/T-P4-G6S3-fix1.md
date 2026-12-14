# T-P4-G6S3 수정 1 — 리뷰 1 높음 2(TP4G6S3-01 · 02)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be · qa(SSO 설정 경로 · 시험 준비 — 조정자 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-107, 브랜치 Jake0415/t-p4-g6s3(a02b01c1 위에 이어서). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 회차 수정 1.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(전문)
```
• 치명 0 · 높음 2 · 중간 3 · 낮음 0
  • [TP4G6S3-01] 높음 · apps/api/test/integration/auth-sso.test.ts:535 · BH-login-004는 SSO 실패 배너와 오류 ID를 요구하
    지만, 이 시험은 로컬 로그인 뒤 정책값을 확인합니다. D-094 §6에 따라 BH-login-004 태그를 떼고 F-1452 추적을 남기세요.
  • [TP4G6S3-02] 높음 · e2e/rbac/p4-bypass.spec.ts:861 · DA(tda)가 빠져 있고, Admin 성공은 망 제한을 해제한 뒤에만 확인합
    니다. DA의 403과 거절 감사를 확인하고, 실제 요청 주소를 포함한 허용 망에서도 Admin 성공을 검증하세요. 근거는 시험 계
    획 §1 T9와 docs/ux/14-user-account-auth.md:103입니다.
  • [TP4G6S3-03] 중간 · e2e/fixtures/mock-idp.ts:36 · MOCK_IDP_DATA_DIR를 바꾸면 API는 새 CA를 쓰지만 시험의 IdP 제어 요
    청은 기본 폴더의 CA를 읽어 TLS에 실패할 수 있습니다. MOCK_IDP_CA_FILE을 우선하고, 그다음 API와 같은 데이터 폴더에서
    CA를 읽으세요.
  • [TP4G6S3-04] 중간 · scripts/playwright-reporters.mjs:147 · 다른 드라이브와 UNC 경로에서 SSO 설정 주입이 조용히 생략되
    어 관문에서 다시 409가 날 수 있습니다. 지원하지 않는 경로는 실행 전에 진단하고 같은 드라이브의 경로를 안내하세요.
  • [TP4G6S3-05] 중간 · apps/api/test/integration/auth-sso.test.ts:542 · 보고된 RED는 환경 실패를 재현했지만, F-1452의 기
    본값 고정 회귀나 F-1498의 권한·감사 회귀에서 해당 단언이 실패하는 기록은 없습니다. 각 동작의 RED 결과를 남기세요.
  git diff --check와 공백 경로 변환을 직접 확인했습니다. 대상 SSO 파일의 시작·종료 DB 복원과 시험 API 환경 변수의 적용 범
  위를 코드에서 확인했습니다. 관문 순서 실행과 통합 시험은 재실행하지 않았습니다.
```

## 고칠 것(높음 2건만 — 중간 03 ~ 05는 followups로 간다, 손대지 않는다)
- TP4G6S3-01: apps/api/test/integration/auth-sso.test.ts:535 — 이 시험이 덮지 않는 BH-login-004 태그를 뗀다(D-094 §6). F-1452 추적은 남긴다. 태그를 떼서 BH-login-004가 통과하지 않은 행이 되면 그대로 두고 보고한다.
- TP4G6S3-02: e2e/rbac/p4-bypass.spec.ts:861 F-1498 — DA(tda)의 비상 로그인 403 + 거절 감사 단언을 넣고, Admin 성공은 망 제한을 끄지 말고 실제 요청 주소가 들어간 허용 망 설정에서 확인한다(시험 계획 §1 T9 · docs/ux/14-user-account-auth.md:103). 끝나면 설정을 되돌린다.
- 각 RED 증거(기대값을 일부러 바꿔 실패).

## 검사
- 바꾼 통합 파일 · p4-bypass.spec.ts --workers=1(여유 메모리 5GB 이상) · npm run lint. 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
