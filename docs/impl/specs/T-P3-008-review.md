역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-008.md(‘007 넘길 것’ 포함), 007 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-007-review.md, 결정 D-091(사전 계약 묶음) · D-073(적용 범위) · D-092 덧붙임 4(행위자 가드), docs/arch/01-backend-architecture-v1.md §13
작업: T-P3-008 리뷰 — `git diff 32787e3f..1106c4b7`(008만 — 32787e3f는 007 계약을 합친 커밋). worktree t-p3-008. apps/api(dict · approvals · catalog · auth/actor-check) · apps/api 계약 사본 · apps/web/test/dict-page.test.ts 픽스처 2곳.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- 계약 사본 3개가 007 조각과 같은지(대조 시험 20/20), 검색 조건(st · dg · fscope · fcha · since · flen · fdom · disc · sort=recent) SQL이 rules parseSearchConditions · 목업과 같은 결과인지, 빈 값 400 · recent+cursor 400.
- 신청 검사와 반영이 **같은 함수**(rules finalDictScope · dictScopeProblems · DICT_AFTER_FIELDS · dictAfterFieldOk)를 쓰는지, 명시적 비움('' · null) 보존(TP3007-01), 원본 ctx.orig.
- 권한: 가드 + 서비스 재검사(PERMS), 행위자 복수 헤더 missing(F-873 · F-840), 403 · 409.
- 상세 scope · usageSplit · relations.domains, BH-approvals-081 check_ver · rulesVerAtSubmit, F-415 스키마 등록, 쪽 상한 detail(F-406).
- 기존 시험 기대값을 바꾼 곳(보고 목록: approvals-apply 단위 · apply-item-check 2 · dict-check toCheckItem · dict-sql · approvals-g6f16 · actor-guard)이 새 결정에 근거하는지 — 단언 약화가 아닌지.
- **조정자 판단(지적하지 않음)**: 기본 검색이 공통 폐기 9건을 뺌(계약 disc 기본 — D-091). F-400(NBSP 검색 — 0003 마이그레이션) · F-934 fcha 자리수 · F-935 · F-938 문구는 계약 담당 followup.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3008-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
