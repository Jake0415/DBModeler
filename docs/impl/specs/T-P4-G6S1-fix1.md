# T-P4-G6S1 수정 1 — 리뷰 1 높음 3건(01 ~ 03)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE + qa(제품 SystemTab 일부 + 시험)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-105, 브랜치 Jake0415/t-p4-g6s1(fe002d35 위). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 1.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**(다른 작업자 4명이 함께 돈다). 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지(Edit 사용).

## 고칠 것(아래 원문 — 시험 먼저 → RED → 고침)
- 01: 409 뒤 다시 읽기가 409 전에 시작된 GET을 재사용하지 않게(새 조회 강제 — 예: invalidate/cancel 뒤 fetch, staleTime 0). 먼저 시작한 GET이 늦게 끝나는 경우 단위 시험.
- 02: 409 직후 GET이 실패해도 이후 성공한 조회가 verifyCols에 이어져 미확인이 풀리고, 서버 값으로 되돌리면 이탈 확인이 사라짐을 단언.
- 03: support.ts savePolicy가 변경 전후 값으로 기대할 창(조이는 변경 = ‘결재 정책 저장’ / 느슨해지는 변경 = ‘기관 담당자 확인 요청’)을 정해 그 창만 받는다. 느슨해지는 변경은 확인 요청 생성과 확인 전 미적용을 단언(D-135 ②, 목업 488 · 506). 이 도우미를 쓰는 시험(s04 · approvals-g6b10/11 · req-g6b16-a/c)을 다시 돌린다.
- 중간 04 ~ 06은 손대지 않는다(followups). 단 04(화면 표시)를 01 · 02 고치며 자연히 연결하게 되면 함께 해도 된다.

## 범위(쓰기 허용)
apps/web/src/pages/settings/system/* · apps/web/test/p4-g6s1.test.ts, e2e/scenarios/support.ts 및 이 도우미를 쓰는 시험 파일(위 목록).

## 금지
apps/api · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 web vitest(VITEST_MAX_FORKS=2) · 위 E2E 파일 하나씩 --workers=1. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.

## 리뷰 1 원문
• 치명 0 · 높음 3 · 중간 3 · 낮음 0
  • [TP4G6S1-01] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:246 · fetchQuery가 409 전에 시작된 GET을 재사용
    하면 낡은 응답을 verifyCols에 넘겨 초안과 이탈 확인을 지울 수 있습니다. 충돌 뒤 새 조회를 시작하고, 먼저 시작한 GET이
    늦게 끝나는 경우를 시험하세요. 근거 D-154.
  • [TP4G6S1-02] 높음 · apps/web/src/pages/settings/system/SystemTab.tsx:168 · 409 직후 GET이 실패하면 이후 재조회가 성공
    해도 미확인 상태가 남습니다. 마지막 입력을 실제 서버 값으로 되돌려도 이탈 확인이 계속 뜹니다. 이후 성공한 조회도
    verifyCols에 연결하고, 복구 뒤 이탈 확인이 풀리는지 단언하세요. 근거 D-154.
  • [TP4G6S1-03] 높음 · e2e/scenarios/support.ts:284 · 두 사유 창을 모두 허용하고 확인 요청도 선택적으로 처리해, 완화 변
    경이 일반 저장으로 즉시 적용돼도 도우미가 통과합니다. 변경 전후 값으로 기대할 창을 정하고, 완화 변경은 확인 요청 생성
    과 확인 전 미적용을 단언하세요. 근거 D-135 ②, 목업 488·506.
  • [TP4G6S1-04] 중간 · apps/web/src/pages/settings/system/SystemTab.tsx:374 · 409 뒤 미확인 상태를 내부에만 저장해 화면
    에 ‘서버 값 확인 못 함’이 표시되지 않습니다. 컬럼 행에 상태를 연결하고 조회 성공 시 해제되는지 확인하세요.
  • [TP4G6S1-05] 중간 · e2e/behaviors/req-g6b16-a.spec.ts:742 · MD-41이 목업과 다른 기관 정보 · 결재선 알림을 기대합니다.
    저장값 검증은 유지하고, 알림 문구 차이는 목업 499 기준으로 별도 추적하세요.
  • [TP4G6S1-06] 중간 · e2e/scenarios/s04-self-approval.spec.ts:66 · 시작 정책이 이미 목표값이면 저장을 건너뛰면서도 tadm
    이 오늘 저장했다고 단언합니다. 시작 정책을 명시적으로 준비해 변경과 감사 기록을 매번 검증하세요.
  S-13의 180초 상향은 DB 복원 두 번을 포함한 시험에만 적용하며 기존 단언을 유지하므로 타당합니다. 정적 리뷰를 수행했고 시
  험은 재실행하지 않았습니다.

