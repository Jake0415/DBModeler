역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-107.md, docs/ux/07-dict-excel-roundtrip.md, 목업 docs/ux/mockups/uploads.html(SC-15) · dictionary.html([내려받기 ▾]) · approvals.html(엑셀 일괄 문서) · import-excel.html + assets/app.js, docs/ux/01-design-guide.md, 계약 packages/api-client/contract/fragments/dict-batch.openapi.json, 010 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-010-review.md(F-1004 ~ F-1009)
작업: T-P3-107 리뷰 — git diff f467fac5..a6307208(101 병합 뒤 이 작업만). worktree t-p3-107. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- SC-15 업로드 이력: 목업 문구 · 순서 · 상태 · 상세 · [이어서 작업] 주소 · 남의 묶음(excel.viewall) · cursor 이어 받기.
- 권한: 업로드 이력 dict.view(남의 묶음 excel.viewall) · 편집용 내려받기 dict.view · 보정 · 신청 · 보류 다시 검증 dict.request — 숨김(DOM 0) · 흐리게 + 이유 · 403 안내(목록 · 행 조회 403이 빈 목록이 아닌지).
- 사전 [내려받기 ▾]: 계약(POST /dict-exports · X-Baseline-Id) 사용 · 파일명 · 실패 안내.
- 결재함 batch 칸 표시 · [보완해서 다시 신청] 경로.
- 010 후속 F-1004 ~ F-1009가 실제로 고쳐졌고 시험이 실패를 잡는지.
- 시험이 가짜 서버 때문에 느슨하지 않은지.
- 조정자 판단(지적하지 않음): typecheck 13건(main 옛 dist) — 101 · 103 병합 뒤 해소. dict-batch 연산이 생성 클라이언트에 없어 api.request를 쓴 것(F-1022). 정의서 가져오기 매핑 줄이 목업에 없는 표시인 것(지시서 4번 — F-1023). dict-exports kind 한 종류 · 결재함 기준본 ID 없음(계약 차이 — F-1020 · F-1021).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3107-, 파일:줄 · 문제 · 근거 · 제안. 12줄 이내. outcome: 치명 · 높음 0이면 succeeded.
