# T-P4-APL 수정 2 — 재리뷰 1 높음 1(TP4APL-R01 — 수정 1이 만든 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: contract + be. 제품 작업 — 회차: 수정 2, 모델 claude-opus-5-5 · medium.
- worktree t-p3-104, 브랜치 Jake0415/t-p4-apl(지금 7111683e, 이어서 커밋). DB는 이 worktree 것만. 다른 브랜치 병합 금지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: 수정 1 지시서 scratchpad T-P4-APL-fix1.md(리뷰 1 전문) · 아래 재리뷰 1 전문.

## 재리뷰 1 전문(gpt-6.2-sol · medium)
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 1
  • TP4APL-01 고침. 워커 반영 완료 후 같은 rev의 마지막 대기 승인에만 목록·필터·CSV의 사전 반영 표시가 붙습니다.
  • TP4APL-02 일부 고침. 최종 재검사 실패는 모델 확정에 포함하고 DA 승인 실행 취소는 제외합니다. 재검사 실패의 내용 칸
    에 회귀가 생겼습니다.
  • TP4APL-03 고침. 필수 필드 4개를 채웠고, 이 작업 트리의 생성 타입을 연결한 웹 타입 검사는 오류 0건입니다.
  • [TP4APL-R01] 높음 · apps/api/src/approvals/approvals.service.ts:1022 · 재검사 실패 시 step과 rev가 그대로인데
    before만 저장해 감사 목록에 두 필드가 변경됐다고 표시합니다. BH-audit-004와 AuditListItem 계약에 맞게 before와
    after에 같은 값을 기록하고 changed가 빈 배열인지 검증하세요.
  • [TP4APL-R02] 낮음(후속) · apps/web/test/fixtures.ts:91 · kind: 'set'으로 덮어써도 kinds가 ['role']로 남습니다. 현
    재 웹 단언은 kind를 읽습니다. 기본 kinds를 최종 kind에서 계산하세요.
  목록과 CSV 모두 D-144 ⑤의 감리 범위 조건을 적용합니다. 기본 웹 타입 검사는 main에 연결된 이전 타입으로 TS2561이 발생
  했습니다. 단위·통합 시험은 재실행하지 않았습니다.
```

## 고칠 것(실패하는 시험 먼저 → RED → 고침)
1. TP4APL-R01: apps/api/src/approvals/approvals.service.ts:1022 부근 — 최종 재검사 실패 감사 기록이 before만 저장해 step · rev가 바뀐 것으로 보인다. BH-audit-004와 AuditListItem 계약대로 before와 after에 같은 값을 기록하고, 감사 목록 응답의 changed가 빈 배열이며 내용 칸이 수정 1 전과 같게 나오는지 단위 · 통합 시험으로 단언.
- 재리뷰 낮음 R02(fixtures.ts kinds)는 고치지 않는다(조정자가 followups F-1464).

## 검사(G1)
- npm run typecheck(전 workspace) · npm run lint · 바꾼 vitest(VITEST_MAX_FORKS=2) · 바꾼 통합 시험 파일(여유 메모리 5GB 이상). API를 바꾸면 npm run api:export · api:generate 결과 커밋. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2 · 재리뷰 1 높음 1.
