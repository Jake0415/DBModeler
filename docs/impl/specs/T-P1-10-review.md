역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-10 리뷰 — 감사 로그 화면(SC-58) · 경로 가드 RequirePerm(F-190) · SessionGate 갈래 함수 authRedirect
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-10.md(할 일 1 ~ 12 · 조정자 판정 ① ~ ⑤) · 목업 docs/ux/mockups/audit.html · assets/app.js · 동작 목록 docs/impl/trace/behaviors/audit.json(BH-audit-001 ~ 021) · docs/ux/22-list-standard.md · docs/ux/15-rbac.md 50줄 · 29-rbac-r2.md(R-15 · R-12) · API apps/api/openapi/openapi.json GET /api/v1/audit/events
검토 대상: worktree t-p1-10(브랜치 Jake0415/t-p1-10) · 범위 702b9cf..935e213(c320065 GREEN · bfd9361 스타일 · 935e213 G1)
명령: `git diff 702b9cf..935e213 --stat` 뒤 필요한 파일만 `git diff 702b9cf..935e213 -- <파일>`
추적 ID: SC-58 · R-15 · BH-audit-001 ~ 021

구현자 요약: AuditPage · filters.ts(주소 q · f · per 읽기/쓰기, 기간 대응) · rows.ts(행 표시 순수 함수 — KST 일시 · 배지 색 · REQ- 링크 · changed 이어 쓰기) · RequirePerm(/audit, canNow(me,'audit.view') 아니면 403 이동 · 요청 0건) · authRedirect(SessionGate 갈래를 함수로 뺌, 목록 요청의 401/403도 같은 함수). web 224 · lint 0 · ci 0 · G1 1383 · 바뀐 파일 줄 커버리지 99.6%.

조정자 판정(지적하지 않음 — 지시서 '조정자 판정' 그대로): ① 내용 칸 = changed ' · ' (후속 F-196) ② [내려받기] 안 그림(후속 F-195, BH-audit-020 못 덮음) ③ ~ ⑤ 기본안. E2E(Playwright)는 T-P1-11 뒤 QA 몫 — 사례 목록만.

중점:
1. 권한: 가드가 `canNow`(PERMS 한 곳)로만 판정하는가(역할 이름 비교 없음) · 403 이동 전 목록 요청이 0건인가 · 403 주소의 need · what이 URLSearchParams로 안전한가 · 세션 바뀜(로그아웃 · 다른 사용자)에서 이전 사용자의 감사 행이 캐시로 보이지 않는가(질의 키 · 캐시 비우기).
2. 보안: 모든 값이 글자로만(dangerouslySetInnerHTML · innerHTML 없음) · 링크는 `REQ-` 대상만 + encodeURIComponent · 서버 detail의 내부 경로 · 스택을 그리지 않음 · console.* · 저장소에 감사 내용 안 남김.
3. 주소 상태: 모르는 f · per 무시 · q 글자 그대로 · replace로 쓰기(뒤로 가기 기록 안 쌓임) · 기간 대응(30 · 365 · 0 ↔ '30' · '365' · 'all').
4. 표시: 일시가 브라우저 시간대와 상관없이 KST(시험이 TZ를 바꿔도 같은 글자인가) · 건수 줄은 응답 counts로(받은 행 수 아님) · 빈 결과 세 가지 판정이 응답 수 · 필터 유무로 · 오류(400 · 네트워크) `er fail`.
5. 401/403 갈래: authRedirect로 뺀 뒤 SessionGate 기존 동작이 바뀌지 않았는가(T-P1-08 시험이 그대로 통과하는가) · 소문자 code(forbidden · unauthenticated)도 처리.
6. 페이지 이어 받기(커서): 중복 · 누락 · 필터 바뀔 때 앞 커서 재사용 없음.
7. 시험이 실제 DOM · 요청을 단언하는가(모의로 거짓 통과 없음) · 범위 밖 파일 없음 · G1 요약에 비밀 값 · 홈 경로 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/web`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP110-, 01부터). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
