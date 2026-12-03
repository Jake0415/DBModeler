역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-05 리뷰 — 설정 › 사용자 API(목록 · 상세 · 등록 · 수정 · 초기화 · 잠금 해제 · 중지 · 다시 사용) · 자기 보호 · 마지막 Admin · 높은 역할 Q-6 임시 거절 · 같은 tx 감사 · 세션 회수
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-05.md(조정자 판정 포함) · docs/impl/roles/be.md · docs/arch/01-backend-architecture-v1.md(§13 우선) · docs/arch/05-api-contract.md §2 · packages/rules PERMS(users) · docs/ux/15-rbac.md · 29-rbac-r2.md · 목업 docs/ux/mockups/settings.html(사용자 탭) · assets/app.js(사용자 관리 부분)
검토 대상: worktree t-p1-05(브랜치 Jake0415/t-p1-05) · 범위 b58c570..b472588(50867a1 구현 · ce2a468 자기 보호 먼저 · b472588 G1)
명령: `git diff b58c570..b472588 --stat` 뒤 필요한 파일만 `git diff b58c570..b472588 -- <파일>`. 생성물(apps/api/openapi/openapi.json · packages/api-client/src/generated)은 api:export · api:generate 결과인지만 확인.
추적 ID: 없음(배정 행 0)

조정자 답(지적하지 않음):
- 높은 역할(biz · da · owner · admin · auditor) 부여는 Q-6 보류 — 임시로 409 CONFLICT_STATE + detail.reason needs_owner_confirm, 첫 기관 담당자만 예외. 이 동작이 한 곳에 모여 있는지만 본다.
- 오류 code는 domain 코드 + detail.reason(F-171). 기존 소문자 code(guards · auth)는 F-138에서 옮김 — 이 작업 밖.
- If-Match 미요구(F-172). 표가 없어 뺀 것(확인 대기 상태 · 겸임 사유 · 본인 알림 · 결재 공백 안내)은 보고에 목록으로 있음.

중점:
1. **권한(가드 + 서비스 재검사)** — 8개 엔드포인트 모두 users 권한 가드가 있고, 서비스가 쓰기 직전(잠금 뒤) DB에서 실행자 권한 · 상태를 다시 읽는가. 권한이 그사이 빠지면 403인가. 조회도 users만인가(목업 · PERMS와 같은가). 쓰기에 SESSION_ORIGIN_MISMATCH가 걸리는가.
2. **자기 보호** — 자기 역할 · 담당 변경 · 자기 중지 · 자기 초기화 등이 모든 경로(PATCH 일부 칸 · 대소문자 다른 ID · 같은 값 다시 보내기)에서 막히는가, 연락처 변경만 허용되는가.
3. **마지막 Admin** — advisory 잠금 키 · 범위가 모든 Admin 감소 경로(역할 빼기 · 중지 · 기한 · 잠금?)를 덮는가, 다시 세기가 잠금 안에서 일어나는가, 교착 가능성, 첫 기관 담당자 동시 등록.
4. **Q-6 임시 거절** — 우회 경로(등록 · 수정 · 역할 배열 순서 · 대소문자 · 중복 값 · 조회만과 섞기)로 높은 역할이 들어가지 않는가. 첫 기관 담당자 예외 조건이 좁은가(이미 있으면 예외 아님).
5. **감사 · 회수** — 모든 쓰기가 같은 tx에서 감사를 남기는가(실패 시 롤백 · changed:false면 안 남김), why 전 → 후에 비밀번호 · 임시 비밀번호 · 해시가 없는가, 역할 축소 · 중지 · 초기화가 세션 회수(sess_rev)를 같은 tx에서 하는가.
6. **입력 · 임시 비밀번호** — 임시 비밀번호가 응답에 한 번만, 로그 · 감사 · 오류에 없음. ID 소문자 정규화 · 예약 ID · 중복 검사 경합(유일 제약 위반 → 409). 목록 q · cursor · limit 주입 · 상한. 범위 밖 파일 없음 · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음.
금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/api/test/iam`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP105-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
