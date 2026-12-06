역할: rbac-auditor
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/rbac-auditor.md, 처음 지시서 docs/impl/specs/T-P1-12.md, 처음 결과 e2e/rbac/T-P1-12-audit.md(브랜치 Jake0415/t-p1-12), docs/impl/03-test-plan.md §4(계정 표 — texp · tstop · tdatmp) · 01-task-list S-09
작업: T-P1-12 수정 1 — 처음 실행의 불일치 17칸 원인 정리(구현 결함이 아니라 시험 쪽 원인으로 조정자 판정) 뒤 다시 실행
난이도: L2
모델 · effort: Codex gpt-6.2-sol · medium(쓰기 가능 터미널)   회차: 수정 1 (2026-12-04 모델 규칙)
이어받기: worktree t-p1-12(브랜치 Jake0415/t-p1-12) · 직전 SHA f6dae92. 서버 · DB는 이 worktree 것만.
권한 영향: 검사만. **perm-matrix.json · rbac-matrix.md · PERMS를 바꾸지 않는다**(바꿔야 할 것 같으면 멈추고 ask).
추적 ID: T-P1-12 · R-04 · R-05 · R-15

조정자 판정(불일치 17칸):
1. **사용자 관리(users) 11칸 — 브랜치 기준이 오래됨.** t-p1-12는 acef713에서 갈라져 T-P1-09(설정 › 사용자, main df779e8) 병합 전 화면으로 시험했다(tadm 버튼 없음 · 다른 계정 /settings 403 안내 없음). → 먼저 `git merge origin/main`(충돌은 e2e/rbac/* 범위에서만 풀고, 다른 파일 충돌이면 멈추고 ask) → `worktree-env.ps1 -Seed -TestAccounts` · `e2e:db:reset -- --snapshot` 다시 → 다시 실행. 그래도 다르면 화면 선택자 · 기대 문구를 **목업(settings.html)과 권한표**에서 다시 확인하고, 구현이 다르면 실패로 남긴다.
2. **texp · tstop 4칸(audit.view · users) — 계정 상태 반영 누락.** 시험 계획 §4: 기한 만료 · 사용 중지 계정은 **로그인 거부 + 이유 문구, API도 거부**. 세션을 못 얻으므로 ‘403 + 역할 이유’가 아니라 ‘로그인 거부(이유 문구) + 세션 없이 API 401’이 기대다. 생성기에서 계정 상태(만료 · 중지)를 권한 판정보다 먼저 적용해 기대를 만든다(권한표 칸은 그대로 거부로 세고, 거부 방식만 상태에 맞춤). 이유 문구가 목업과 다르면 실패.
3. **tdatmp 2칸 — 변경 전용 세션 반영 누락.** S-09 · R-05: 비밀번호를 바꾸기 전에는 변경 외 API 403 `SESSION_PASSWORD_CHANGE_REQUIRED`, 바꾼 뒤에는 역할 권한대로. 권한표 칸(역할 권한)은 **비밀번호를 바꾼 뒤** 판정하고, 바꾸기 전 잠김은 지금처럼 별도 우회 시험으로 둔다. 시험 뒤 계정 상태가 다음 파일에 새지 않게(시나리오 DB 초기화 또는 되돌림).
4. G1 첫 실행의 Vitest 작업자 오류 1 · pending 35는 메모리 부족 의심(환경) — 다시 실행해 결과로 보고.

남은 칸(표면 없음 798 · 결재 112행 · R-04 P2/P3)은 처음 판정대로 ‘표면 없음’ — 시험을 만들지 않는다(뒤 단계 관문에서 활성).

할 일 순서: main 병합 → 생성기 고침(상태 우선 규칙 — 단위 시험 먼저) → 다시 생성 → `npm run e2e -- --workers=1 e2e/rbac` → trace:test → test:record(회차 `수정1`). 결과 기록은 e2e/rbac/T-P1-12-audit.md 갱신.
쓰기 범위: e2e/rbac/*(perm-matrix.json 제외) · scripts/rbac-* 생성기(있으면) · scripts/test/*(생성기 시험).
완료 보고: 병합 결과(충돌 유무) · 분모 표(실행 · 통과 · 실패 · 표면 없음) · 남은 실패 칸(계정 · 권한 · 기대 · 실제 · 재현 · 원인 작업 추정) · 상태 우선 규칙 설명 · G1 요약 · 커밋 SHA. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
