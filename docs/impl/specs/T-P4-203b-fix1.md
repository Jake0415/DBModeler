# T-P4-203b 수정 1 — 리뷰 1 높음 3건(TP4203b-01 · 02 · 03)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be + e2e(맡은 파일)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-107, 브랜치 Jake0415/t-p4-203b(지금 커밋 6b372db8 위에 이어서). DB는 이미 배정됨 — -Reset 하지 않음(worktree-env는 -Name 'Jake0415/t-p3-107').
- 모델 claude-opus-5-5 · medium · 회차 수정 1. 제품 작업(보안 · 개인정보).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(Sol medium)
```
• 치명 0 · 높음 3 · 중간 4 · 낮음 0
  [TP4203b-01] 높음 · apps/api/src/iam/me-profile.service.ts:81 · 관리자 연락처 수정은 profile_rev를 올리지 않아, 먼저 열
  린 마이페이지에서 표시 이름만 저장해도 최신 연락처를 덮어씁니다. 프로필 값을 바꾸는 모든 경로에서 같은 리비전을 갱신하
  세요. 근거는 백엔드 설계 §6의 If-Match 규칙입니다.
  [TP4203b-02] 높음 · apps/api/src/iam/me-profile.service.ts:42 · 로컬 비밀번호가 잠긴 계정은 유효한 SSO 세션으로도 프로
  필 저장과 다른 기기 로그아웃이 401로 막힙니다. 쓰기 재검사에 공통 세션 유효성 기준을 적용하세요. 근거는 docs/ux/14-
  user-account-auth.md:83입니다.
  [TP4203b-03] 높음 · e2e/behaviors/p4-204-mypage.spec.ts:366 · 테스트 메일 API의 202와 응답 주소만 확인해 결재 알림이 옛
  주소로 가거나 발송에 실패해도 통과합니다. 실제 결재 알림을 발생시키고 새 주소로 수신했는지 단언하세요. 근거는 BH-
  mypage-060과 D-094 §6입니다.
  [TP4203b-04] 중간 · apps/api/src/iam/me-profile.service.ts:40 · 쓰기 직전 계정 리비전만 확인하므로, 개별 로그아웃 전에
  가드를 통과한 쓰기가 회수 후에도 커밋될 수 있습니다. 트랜잭션에서 요청 세션이 여전히 유효한지 다시 확인하세요.
  [TP4203b-05] 중간 · apps/web/src/pages/mypage/profileForm.ts:94 · 저장 응답을 기다리는 동안 입력한 내용도 성공 시 지워
  집니다. 저장 중 편집을 잠그거나 요청에 포함된 변경만 지우세요.
  [TP4203b-06] 중간 · apps/web/src/pages/mypage/profileForm.ts:74 · 중복으로 판정된 주소는 재검사 대상에서 빠져, 상대가
  주소를 변경한 뒤에도 페이지를 다시 열기 전까지 저장할 수 없습니다. 저장을 다시 시도할 때 서버에서 중복 여부를 확인하세
  요.
  [TP4203b-07] 중간 · apps/web/src/pages/mypage/ProfileTab.tsx:154 · 프로필 조회가 실패해도 입력란은 계속 로딩 중으로 표
  시되고 표시 이름 칸에는 잠긴 이유가 연결되지 않습니다. 로딩과 실패를 구분하고 편집 불가 사유를 각 입력란에 연결하세요.
  검증 · git diff --check 통과. 리뷰 대상 클라이언트 소스로 재실행한 Vitest 68건 통과. 통합 테스트와 E2E는 미실행.
```

## 조정자 판정
- TP4203b-01 · 02 · 03: 막는 실패 — 이번에 고친다.
- TP4203b-04 ~ 07(중간): followups F-1486 ~ F-1489 — 이번에 고치지 않는다.

## 고칠 것(각 항목 RED → GREEN 증거)
1. TP4203b-01: 프로필 값(연락처 · 표시 이름 등 profile_rev가 지키는 칸)을 바꾸는 **모든** 경로 — 관리자 연락처 수정(사용자 관리 쪽 서비스 포함) — 에서 profile_rev를 올린다. 통합 시험: 마이페이지를 연 뒤(옛 rev) 관리자가 연락처를 바꾸면, 옛 rev로 표시 이름만 저장해도 409(계약 코드) · 최신 연락처 유지. 백엔드 설계 §6 If-Match 규칙.
2. TP4203b-02: me-profile.service.ts:42 쓰기 재검사가 로컬 비밀번호 잠김을 세션 무효로 보지 않게 — 로그인 가드 · 다른 me API와 같은 공통 세션 유효성 기준(세션 종료 시각 · 계정 상태 중지 등, docs/ux/14-user-account-auth.md 세션 규칙)을 쓴다. 통합 시험: 로컬 비밀번호가 잠긴 계정의 유효한 SSO 세션으로 프로필 저장 · 다른 기기 로그아웃 성공, 중지 계정 · 끝난 세션은 401 유지.
3. TP4203b-03: e2e/behaviors/p4-204-mypage.spec.ts:366 BH-mypage-060 — 메일 주소를 바꾼 뒤 실제 결재 알림을 일으키고(API로 — DB 직접 insert 금지), 개발 메일 수신함(Mailpit 등 기존 E2E 메일 도우미 — 없으면 만들지 말고 보고)에서 새 주소로 받았고 옛 주소로는 받지 않았음을 단언(D-094 §6).

## 범위(쓰기 허용)
apps/api/src/iam/* · (관리자 연락처 수정 경로) apps/api/src/users 또는 해당 서비스 · apps/api/test · e2e/behaviors/p4-204-mypage.spec.ts · e2e 메일 도우미(기존 동작 바꾸지 않음).

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · apps/web · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint · 바꾼 통합 파일(여유 메모리 5GB 이상) · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · npx playwright test e2e/behaviors/p4-204-mypage.spec.ts --workers=1. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
