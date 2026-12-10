역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/roles/ux.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-019.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-092-p3-start.md(6 · 10), D-074
작업: T-P3-019 리뷰 — `git diff main...Jake0415/t-p3-019`(끝 커밋 fdae2966). worktree t-p3-019. 목업(docs/ux/mockups) · UX 문서 · 동작 목록(docs/impl/trace/behaviors/*.json) 변경.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(목업 = 사양 — 바뀐 동작이 맞고 일관된지)
- **[동작 변경] 표시 항목**(F-671 · F-699 ② · F-709 ① · F-784 · F-797 · F-798 · F-458 · F-459): 근거 문서(UX 문서 · 결정 · rules)와 맞는지, 다른 화면 · app.js 공통 함수에 뜻하지 않은 파급이 없는지(특히 F-699 ② compOf 변경이 홈 · 시스템 배지 · 영역 배지 값을 바꿈 — rules compliance.ts와 같은 식인지).
- **권한 문구**(F-692 ① ‘모델러 · 업무 담당자 · DA’, F-458 조회 범위 403, F-459 조회 전용): docs/ux/15-rbac.md · 29-rbac-r2.md · packages/rules PERMS와 맞는지. 남겨 둔 ‘모델러 · DA’ 목록이 정말 다른 권한인지.
- **동작 목록 json**: 바꾼 BH id(수정 · 새 행 538 · 220 · 221 · error 021 · 022 · exempt 104)가 목업 줄과 맞고 id를 재사용 · 중복하지 않는지, 이미 통과하던 E2E의 기대 문구가 바뀌는 행은 보고에 목록으로(FE 따라가기 필요).
- 변경 기록(각 UX 문서)이 남았는지. 인라인 스크립트 문법 오류 없는지(줄 중간 `//` 주석 금지 규칙).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만(브라우저로 목업 열기는 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3019-, 파일:줄 · 문제 · 근거 · 제안. 끝에 ‘E2E 기대가 바뀌는 BH id’ 목록. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
