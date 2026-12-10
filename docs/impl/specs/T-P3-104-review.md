역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-104.md, 계약 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-101.md · 101 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-101-review.md, docs/ux/07-dict-excel-roundtrip.md, 목업 docs/ux/mockups/excel-import.html + assets/app.js, 동작 목록 docs/impl/trace/behaviors/excel-import.json(BH-excel-import-001 ~ 040 · 140), 결정 D-092 덧붙임 5
작업: T-P3-104 리뷰 — `git diff 17175b6b c5bbfea0 -- apps/web`(104만 — 17175b6b는 시작 때 101 합침, 그 뒤 101 수정 1 합침은 apps/web을 바꾸지 않음). worktree t-p3-104. apps/web/src/pages/excel-import(새) · App.tsx 라우트 · 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- 1 ~ 4단계 문구 · 순서 · 상태 · 단계 막대 · 하단 바가 목업과 같은지, BH 태그가 붙은 시험이 행 사양의 기대값을 정확히 단언하는지(D-094 6).
- 계약(dict-batch 조각)과 맞는지: 올리기(202) → 폴링(DICT_BATCH_POLL_MS) → 열 매핑 PUT → 검증 · 분류 건수, 20MB · 10만 행 · 파일 오류 배너(IMPORT_ISSUE_CODES · dictUploadLimitMessage), 취소(discard).
- 권한: 업로드 · 가이드 dict.view, 고치기 · 신청 dict.request — 조회 전용 배너 · 숨김(DOM 0) · 흐리게 + 이유 · 403. 역할 이름 비교 금지(PERMS).
- 작업자가 밝힌 목업과 다른 점 7개 중 계약 때문에 어쩔 수 없는 것과 화면이 바로 맞출 수 있는 것을 가른다.
- **조정자 판단(지적하지 않음)**: typecheck · 업로드 form 시험 2건 실패는 worktree node_modules가 main 패키지를 보는 환경 문제(101 병합 뒤 풀림). ‘설명에 덧붙이기’ 매핑 선택지는 계약 보강 followup. 5 · 6단계는 105 · 106 몫. api.request 우회(F-976).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3104-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
