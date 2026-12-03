역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, **원래 지시서 docs/impl/specs/T-P1-06.md(범위 · 완료 기준 · 금지 그대로)**
작업: T-P1-06 이어서 — 앞 작업자가 사용 한도로 멈춘 자리(WIP 51576f3)부터 끝까지
난이도: L2
모델 · effort: claude-opus-5-5 · high   회차: 처음(이어서 — 회차로 세지 않음)
의존 · 이어받기: 같은 worktree t-p1-06 · 브랜치 Jake0415/t-p1-06 · HEAD 51576f3(🚧 wip). 앞 작업자 보고: 목록 API(apps/api/src/audit/) · act → 종류 표(지금 act 6개 → ‘역할·권한’) · 감리 범위(canUser) · 거부 경로 단위 17건 RED → GREEN · build · api:export → api:generate 생성물 커밋 · api:check 통과. `npm test` 전체는 고치기 전 1회만(실패 2 — operation 수 고정값 5 → 6 고침, openapi-no-db 1건 원인 미확인).
권한 영향: 있음 — audit.view(원래 지시서 그대로)

남은 일(앞 작업자 목록 + 조정자 추가):
1. Testcontainers 통합 시험 — 두 달 걸친 기록 · 기간 · 종류 · 검색 · 커서 이어 붙이기(중복 · 누락 0) · counts 세 가지 · 감리 범위 · 403 · neodb_app 계정 조회 · EXPLAIN으로 읽는 파티션 수.
2. `npm test` 전체 다시 — openapi-no-db 시험이 실패하면 원인을 찾는다(5초 시간 초과 불안정이면 한 번 재실행, 또 실패면 보고 — F083 작업에서도 부하 때 시간 초과 관측).
3. **조정자 추가(허용)**: 옛 `GET /api/v1/audit`(apps/api/src/auth/auth.controller.ts 120 ~ 133줄 `AuditController` — 주석 ‘B1에서 audit 모듈로 옮긴다’, 감리 범위 제한 없이 최근 50건)를 **지운다**. auth.controller.ts에서는 그 클래스와 그것만 쓰던 import만 지우고 다른 줄은 건드리지 않는다(T-P1-04가 같은 파일을 고치고 있음 — 병합 충돌을 줄이려고). app.module.ts 등록 정리 · 그 경로를 단언하던 시험은 새 경로로 옮기거나 지운다 · api:export → api:generate 다시(생성물만 커밋). apps/web은 이 경로를 쓰지 않는다(조정자 확인).
4. 질의 매개변수: 계약 규칙(docs/impl/specs/T-P1-02.md · api-contract 문서)에 공용 `Cursor` · `Limit` 매개변수가 있으면 그것을 쓴다. 공용 정의가 packages 쪽에만 있고 apps/api에서 가져다 쓸 수 없으면 지금처럼 두고 보고(후속).
5. 바뀐 파일 줄 커버리지 80% · `npm run lint` 0 · `npm run ci` 0.
6. WIP 커밋은 그대로 두고(이력 고쳐 쓰기 금지) 뒤에 커밋을 더한다. G1 요약: 깨끗한 트리 `npm run trace:test`(Docker 필요 — 이제 통합 시험도 돌린다) → `npm run test:record -- --task T-P1-06 --gate G1 --round 처음 --model "claude-opus-5-5 · high"` → 요약 두 파일 커밋.
7. worker_done 보고(원래 지시서 보고 형식 — act → 종류 표 · EXPLAIN 발췌 · 역할별 결과 표 + TDD 증거 · 옛 경로 삭제 내역).
- 사용 한도에 또 걸리면 앞 작업자처럼 WIP 커밋 + 남은 일 목록을 남긴다.
Placement: this machine (local), the user named it.
