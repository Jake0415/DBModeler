# T-P4-207b 수정 1 — 리뷰 1 높음 2건(TP4207b-02 · 03)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-110, 브랜치 Jake0415/t-p4-207b(지금 커밋 2fd837f7 위에 이어서). DB는 이미 배정됨 — 필요하면 worktree-env.ps1만 다시(-Reset 하지 않음).
- 모델 claude-opus-5-5 · medium · 회차 수정 1. 제품 작업.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(Sol medium)
```
    ▸ Ran 3 commands
• 치명 0 · 높음 3 · 중간 0 · 낮음 0
  • [TP4207b-01] 높음 · apps/api/src/iam/me.service.ts:38 · 만료 위임이 시작 전 위임과 똑같이 ‘예약’으로 표시됩니다. 목업
    은 열린 비활성 행에 ‘예약’을 붙이지만, 계약(packages/api-client/contract/fragments/iam-me.openapi.json:1035)은
    scheduled를 시작 전으로 정의합니다. 만료 작업도 행을 닫지 않습니다(apps/worker/src/jobs/expiry.ts:78). DB 시각으로 만
    료된 행은 current: null로 처리하고, 만료·예약·당일 활성의 기대값을 각각 검증하세요.
  • [TP4207b-02] 높음 · apps/api/src/approvals/approvals.service.ts:405 · 완료된 사전 결재 문서의 외주 참조자는 문서 상세
    에서 같은 이력의 items[].before/after.targetSystem을 원문으로 받습니다. docs/impl/decisions/D-115-p3-rbac-audit.md:16
    의 코드 가림 규칙을 결재 상세 응답에도 적용하세요.
  • [TP4207b-03] 높음 · apps/api/test/integration/p4-202.test.ts:684 · 외주 변경 목록은 대상 행이 빠져도 통과하고, 버전
    XLSX의 가림은 검증하지 않습니다. D-094 §6에 맞춰 목록·CSV·XLSX에서 대상 행을 확인하고, 범위 밖 코드는 가려지며 범위
    안 코드는 유지되는지 단언하세요.
```

## 조정자 판정
- TP4207b-01(만료 위임이 ‘예약’ 표시): **막지 않음.** 목업 mypage.html:302는 열린 위임 중 delegActive가 아닌 행을 모두 ‘예약’ 배지로 보인다 — 지금 구현이 목업과 같다. 계약 설명(scheduled = 시작 전)만 어긋나므로 followups(계약 담당)로 보낸다. 이번 수정에서 고치지 않는다.
- TP4207b-02 · 03: **막는 실패** — 이번 수정에서 고친다.

## 고칠 것(각 항목 RED → GREEN 증거)
1. TP4207b-02: 결재 문서 상세(apps/api/src/approvals/approvals.service.ts:405 근처)의 items[].before · after(와 같은 이력 · 변경 내용 묶음)에 들어 있는 targetSystem 등 열람 범위 밖 시스템 이름을, 외주(열람 범위가 제한된) 사용자에게는 F-1467에서 만든 apps/api/src/dict/history-mask.ts와 같은 규칙(D-115 코드 가림 규칙)으로 가린다. 범위 안 시스템 이름은 그대로 둔다. 통합 시험: 외주 참조자가 RQMS 전용 사전 결재(완료) 상세를 볼 때 가려짐 + 범위 안 사용자는 원문 유지를 모두 단언.
2. TP4207b-03: apps/api/test/integration/p4-202.test.ts:684 외주 변경 목록 시험 — 대상 행이 응답에 있는지 먼저 단언(행이 빠지면 실패)한 뒤, 목록 · CSV · 버전 XLSX에서 범위 밖 코드는 가려지고 범위 안 코드는 유지됨을 단언(D-094 §6). XLSX는 내려받은 파일을 읽어 셀 값을 확인.
- 가림 함수는 한 곳(history-mask.ts 또는 공용 위치 apps/api/src 안)에 두고 사전 · 결재가 같이 쓴다. packages/* 수정이 필요하면 고치지 말고 보고.

## 범위(쓰기 허용)
apps/api/src(결재 · 사전 관련) · apps/api/test.

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · e2e 파일 커밋 · main 병합/push.

## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint · 바꾼 통합 파일(npm run test:integration -- <파일>, 여유 메모리 5GB 이상) · 바꾼 vitest 파일(VITEST_MAX_FORKS=2). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
