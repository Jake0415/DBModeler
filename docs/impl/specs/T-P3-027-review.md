역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-027.md, 결정 D-077(‘F-721 작업의 뼈대’) · D-092 덧붙임 7, 계약 packages/domain/src/actor.ts(t-p3-001 브랜치)
작업: T-P3-027 리뷰 — 브랜치 Jake0415/t-p3-027(끝 커밋 84249456, main + t-p3-001 + t-p3-002 위). 볼 범위: `git diff Jake0415/t-p3-002...Jake0415/t-p3-027`. worktree t-p3-027.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **공용 장치(e2e/fixtures/actor-header.ts)**: playwright-core `_instrumentation`(비공개 API) 리스너로 APIRequestContext.prototype.fetch를 감싸는 방식의 위험 — Playwright 판 올림에 깨질 때 **조용히 헤더를 안 붙이는지, 시끄럽게 실패하는지**(조용히면 높음). 쓰기 4 메서드 · /api/ 경로 · 로그인 · 로그아웃 제외가 계약 needsActorHeader와 같은지, 시험이 직접 넣은 헤더를 덮지 않는지.
- **계정 id**: 세션 쿠키값마다 GET /api/v1/auth/me 캐시 — 같은 문맥에서 계정이 바뀌면 새 값, 세션 없으면 안 붙임. /auth/me 실패 때 동작. 캐시가 문맥 사이에 새지 않는지.
- **끄기 옵션** setActorHeaderAuto(ctx, false)가 그 문맥에만 걸리고, 거절 시험(쿠키 바꿔치기 · 헤더 없음)이 자동 헤더에 가려지지 않는지. 화면(page)에서 나가는 쓰기에는 붙이지 않는지(003 몫 — 화면 쓰기를 가려서 003 결함을 숨기면 높음).
- playwright.config.ts 4줄(조정자 승인) 외 범위 밖 변경 없음 · DB 직접 insert 없음 · 비밀 값이 로그 · 보고에 남지 않음.
- 단위 시험(actor-header.spec.ts) · actor-header-auto.spec.ts가 위를 실제로 잡는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3027-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
