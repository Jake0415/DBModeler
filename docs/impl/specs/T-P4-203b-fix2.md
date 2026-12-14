# T-P4-203b 수정 2 — 재리뷰 1 일부 2건(TP4203b-01 · 03)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be + e2e(맡은 파일)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-107, 브랜치 Jake0415/t-p4-203b(지금 커밋 1cae58e7 위에 이어서). DB는 이미 배정됨 — -Reset 하지 않음(worktree-env는 -Name 'Jake0415/t-p3-107'). Mailpit은 이미 떠 있음 — 재시작하지 않음.
- 모델 claude-opus-5-5 · medium · 회차 수정 2. 제품 작업(보안 · 개인정보).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 재리뷰 1 결과(Sol medium)
```
• 치명 0 · 높음 2 · 중간 0 · 낮음 0
  • TP4203b-01 일부 · apps/api/src/iam/users.service.ts:302 · 관리자 연락처 수정과 이름 변경 승인 시 리비전이 오른다. 다
    만 관리자 부서 수정이 본인 연락처 저장과 겹치면, 관리자 UPDATE가 이전 연락처를 리비전 증가 없이 덮어쓸 수 있다. 대상
    행을 잠근 뒤 현재 값으로 변경 여부를 판정해야 한다. 근거는 백엔드 설계 §6의 If-Match 규칙이다.
  • TP4203b-02 고침 · apps/api/src/iam/me-profile.service.ts:45 · 로컬 잠금 중에도 유효한 세션으로 저장할 수 있다. 중지·
    사용 기한 만료·세션 종료 후 새 요청은 가드에서 계속 401로 차단된다.
  • TP4203b-03 일부 · e2e/behaviors/p4-204-mypage.spec.ts:385 · 실제 결재 알림의 새 주소 수신을 확인한다. 옛 주소로 갈 추
    가 발송이 재시도 대기 중이면 3초 뒤 0통으로 통과할 수 있다. 해당 결재 이벤트의 발송 처리가 끝난 뒤 옛 주소 0통을 확인
    해야 한다. 근거는 BH-mypage-060이다.
  1cae58e7 정적 검토와 git diff --check를 완료했다. 통합 테스트와 E2E는 실행하지 않았다.
```

## 조정자 판정
- TP4203b-01 일부 · 03 일부: 막는 실패 — 이번에 고친다. 02 고침.

## 고칠 것(각 항목 RED → GREEN 증거)
1. TP4203b-01: apps/api/src/iam/users.service.ts:302 근처 — 관리자 수정(부서 등 프로필이 아닌 칸만 바꾸는 경우 포함)이 같은 사용자 행을 UPDATE할 때, 대상 행을 잠근 뒤(SELECT … FOR UPDATE 등) 현재 값으로 프로필 칸 변경 여부를 판정하고, 관리자가 보내지 않은 프로필 칸(연락처 · 표시 이름)은 덮어쓰지 않는다(UPDATE에서 빼기). 프로필 칸을 바꾸면 profile_rev를 올린다. 통합 시험: 본인 연락처 저장과 관리자 부서 수정이 겹칠 때(잠금 대기를 pg_blocking_pids 등으로 확인 — 고정 대기 금지) 본인이 저장한 최신 연락처가 남음 + rev 일관.
2. TP4203b-03: e2e/behaviors/p4-204-mypage.spec.ts:385 — 옛 주소 0통을 고정 3초 대기로 판정하지 않는다. 해당 결재 알림의 발송 처리가 끝났음을 확인한 뒤(예: 그 알림의 메일 발송 상태가 보냄/실패로 확정 — API · 기존 E2E 도우미로, DB 직접 insert 금지; 확인 수단이 없으면 새 주소 수신 확인 뒤 같은 이벤트의 모든 수신자 메일이 Mailpit에 다 도착한 시점) 옛 주소 0통을 단언.

## 범위(쓰기 허용)
apps/api/src/iam/* · apps/api/test · e2e/behaviors/p4-204-mypage.spec.ts · e2e 메일 도우미(기존 동작 바꾸지 않음).

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · apps/web · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(수정 회차)
- npm run typecheck · npm run lint · 바꾼 통합 파일(여유 메모리 5GB 이상) · npx playwright test e2e/behaviors/p4-204-mypage.spec.ts --workers=1. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.
