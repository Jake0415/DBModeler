역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-04 재리뷰 3 — 수정 3(TP104-27 이 연결의 첫 확인 값은 표의 옛 값과 같아도 통지 · TP104-28 중계 시험이 PostgreSQL이 회수 전 값을 읽은 뒤에 회수하도록 순서 강제 · 상태 표 칸별 시험 · 순서 탐색 시험) + main 두 번 합치기(1915697 · a4f8535 — T-P1-06 감사 조회 API 포함)의 뜻 충돌 정리 확인
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 수정 3 재리뷰(조정자 원인 점검 — 사양 · 계약 · 환경 문제 아님, 상태 조합 누락이 원인이라 상태 표 전수 시험으로 대응한 것을 확인하는 재리뷰)
기준 문서: 수정 지시서 docs/impl/specs/T-P1-04-fix3.md · 원래 지시서 T-P1-04.md · 설계 docs/arch/01-backend-architecture-v1.md §13.6 · T-P1-06 지시서(옛 GET /api/v1/audit 삭제 · /api/v1/audit/events)
검토 대상: worktree t-p1-04(브랜치 Jake0415/t-p1-04) · 범위 f7e71ed..6829093(직전 검토 SHA f7e71ed)
- 손으로 고친 파일만 본다: apps/api/src/common/sess-rev.listener.ts · apps/api/test/sess-rev.listener.test.ts · apps/api/test/integration/tcp-proxy.ts · apps/api/test/integration/sess-rev.propagation.test.ts · docs/impl/test-runs/20261203-1253_T-P1-04_수정3.*
- 병합 정리(ebafd26 · 3f93bb3 · 773da18): apps/api/src/app.module.ts(충돌) · packages/api-client/src/generated/operations.gen.ts(api:export → api:generate로 다시 생성) · apps/api/test/integration/auth.session.test.ts · session.race.test.ts(옛 /api/v1/audit → /api/v1/audit/events 3줄). `git show --remerge-diff 3f93bb3` · `773da18` · `git show ebafd26`. main에서 들어오기만 한 파일은 보지 않는다.
- 명령: `git diff f7e71ed..6829093 -- <위 파일>`
추적 ID: ARCH-13.6 · R-05

구현자 요약: align은 표의 옛 값과 비교하지 않는다 — 이 연결에서 처음 확인한 DB 값은 작아도 · 같아도 · 커도 표에 맞추고 통지(미확인 값은 비교에 쓰지 않음). 이 연결에서 확인한 사용자(C)는 마지막 확인 값보다 클 때만 통지. 중복 통지는 연결마다 사용자당 첫 확인 한 번뿐이고, 통지 값은 언제나 DB 값이라 구독자 규칙(자기 rev < e.rev면 끝남)에서 같은 결과(subscribe 주석에 계약으로 적음). 상태 표(N · S · C × 0/1, 사건 6종) 36칸 가운데 불가능 6칸을 뺀 30칸에 시험 하나씩 + 빠진 칸이 없다는 시험 + 순서 탐색 시험(일정 4,000개 · 고정 씨앗). TP104-28: 중계가 hasRow(id, back)를 본 뒤 회수 시작 · hasNotification(back + 1)을 본 뒤 한 조각으로 전달 — 변이 M1(같은 값 통지 생략) · M2(stale 검사 제거)가 통합 시험에서 실패함을 보고. ci 0(단위 800 · 통합 134) · 통합 3회 불안정 0 · 줄 98.87% · G1 934 통과.
구현자가 남긴 것(다시 올리지 않아도 됨): 재연결마다 추적 사용자 수만큼 통지(F-140과 함께 후속) · 순서 탐색 시험 한 건 0.6초 · TCP가 release를 둘로 나누면 통합 시험이 실패하는 불안정 가능성(거짓 통과 아님) · 미확인 동안 앞 연결 값으로 빠른 거부(기존 동작). 후속 F-140 · F-141 · F-142는 다시 올리지 않는다.

볼 것:
① TP104-27 · 28 해결 여부 — 첫 확인 통지가 위조(확인 전) 알림 값으로 표를 낮추거나 통지하는 경로가 없는가(값은 언제나 DB 확인 값) · 상태 표가 코드의 실제 분기와 일치하는가(표에 없는 분기 · ‘불가능’이라 한 6칸이 실제로 일어날 수 있는 경로) · 칸별 시험이 그 칸의 전이 결과(표 값 · 통지 · 상태)를 실제로 단언하는가(표본 3 ~ 4칸 따라가 보기).
② 중계 시험 — hasRow · hasNotification이 서버 메시지 경계를 올바르게 파싱하는가(부분 메시지 · 여러 메시지가 한 조각) · 거짓 통과 경로가 없는가.
③ 병합 정리 — app.module.ts가 06의 감사 모듈과 04의 모듈을 모두 등록하는가 · 옛 /api/v1/audit 경로가 되살아나지 않았는가 · 시험 3줄 변경이 시험 뜻(권한 · 세션 교체 확인)을 약화하지 않는가 · 생성물이 api:export → api:generate 결과와 같은가.
④ 새 결함 · 범위 밖 파일 · G1 요약 비밀 값 · 홈 경로.

금지: 파일 수정 · 커밋 · npm install · npm test · test:integration · trace:test · test:record 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적(TP104-27 · 28)과 병합 정리에 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP104-, 29부터). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
