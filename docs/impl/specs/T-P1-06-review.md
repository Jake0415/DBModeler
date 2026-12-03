역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-06 리뷰 — 감사 조회 API(GET /api/v1/audit/events) · 옛 GET /api/v1/audit 삭제
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-06.md · 이어서 지시서 T-P1-06-resume.md · 목업 docs/ux/mockups/audit.html(24 ~ 104줄 · 63줄 audOnly) · PERMS packages/rules/src/perms.ts:63 · 설계 docs/arch/01-backend-architecture-v1.md §2 · §6 · §13.5 · §13.6 · docs/impl/specs/T-P1-02.md(API 계약 규칙)
검토 대상: worktree t-p1-06(브랜치 Jake0415/t-p1-06) · 범위 f4cc7f8..b8598dd(51576f3 WIP · e8feb41 마무리 · b8598dd G1)
명령: `git diff f4cc7f8..b8598dd --stat` · `git diff f4cc7f8..b8598dd -- apps/api docs/impl/test-runs` · 생성물(packages/api-client/src/generated · openapi.json)은 손으로 고친 흔적이 없는지만
추적 ID: R-15

구현자 요약: apps/api/src/audit/(controller · service · module · kinds.ts ACT_KIND · scope.ts · query.ts) · period 30/365/all · kind 7종 · q(LIKE 이스케이프) · 키셋 커서(at, id) · limit 50/200 · counts(inPeriod · matched · older) · 영구 삭제 늘 제외 · 감리만이면 /^내려받기|공표|사전 반영/ 좁은 범위(counts 포함), 감리 + 다른 audit.view 역할이면 전체 · 가드 x-perm + 서비스 재검사 403 FORBIDDEN · 옛 AuditController(감리 범위 없이 50건) 삭제 · 통합 16건(월 파티션 · 서버 시각 고정 · 커서 이어 붙이기 · EXPLAIN 파티션 2개) · 단위 17건.

중점:
1. **권한 · 범위 누출**: 감리만 가진 사용자가 q · kind · cursor · counts(older 포함)로 범위 밖 기록의 존재 · 수를 알아낼 수 있는가(커서 값에 범위 밖 행의 at · id가 실리는지 포함). 역할 판정이 canUser로만 되는가 · 사용 중지 · 기한 지난 역할 · 담당 범위가 빠지는가. 서비스 재검사가 가드와 같은 규칙인가.
2. **커서**: 위조 · 변조 커서(다른 사용자 · 다른 필터에서 얻은 커서, 미래 시각, 아주 큰 id)가 범위 밖을 보이거나 500을 내지 않는가 · 같은 at의 행에서 중복 · 누락 없는가 · period가 다른 커서를 섞으면.
3. **검색**: LIKE 이스케이프가 모든 특수 문자(\ · % · _)와 ESCAPE 절을 맞게 쓰는가 · 길이 상한 · 대소문자 · 정규화 · SQL 주입 경로 0 · 큰 q로 인한 전체 스캔(파티션 가지치기 유지).
4. **시간 경계**: period 경계(서버 시각 · 시간대 · ‘허용 오차 뒤’ 기록 제외 규칙의 근거) · all에서 older = 0 · counts 질의가 목록과 같은 조건인가.
5. 옛 경로 삭제가 범위(auth.controller.ts에서 그 클래스 · import만)를 지켰는가 · 다른 사용처 없음 · OpenAPI · 허용 목록(api:check)과 맞음.
6. 시험이 실제로 단언하는가(통합 EXPLAIN 시험이 SQL을 잡는 방식이 거짓 통과하지 않는가) · G1 요약에 비밀 값 · 홈 경로 없음 · 범위 밖 파일 없음.
- 구현자가 남긴 것(다시 올리지 않아도 됨): 공용 Cursor · Limit 매개변수 정의 없음(계약 후속) · 가드 403/401 본문 code 소문자(F-138 — T-P1-04 뒤 BE) · (at desc, id desc) 인덱스 없음(Incremental Sort) · ACT_KIND를 domain으로 · 감리 권한 id(F-003 P4) · 이 worktree는 F083 병합 전이라 trace:test에 통합 없음(ci에서 79 통과).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · test:integration · 서버 실행. 읽기 · git diff · git show · `npx vitest run apps/api/test/audit`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP106-). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
