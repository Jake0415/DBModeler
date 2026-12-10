역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-101.md, docs/impl/p3-task-list.md의 T-P3-101 행 · 묶음 ①, docs/arch/01-backend-architecture-v1.md §13, 목업 docs/ux/mockups/import-excel.html(SC-13) · assets/app.js(사전 엑셀 일괄 부분), followups F-396 · F-435 · F-444 · F-386 · F-418
작업: T-P3-101 리뷰 — `git diff 3ad8a774..3d1ddeab`(101만 — 3ad8a774는 007 계약을 합친 커밋이라 제외). worktree t-p3-101. 계약: packages/db(0023_dict_batch · schema-dict-batch · schema-appr) · rules(dict-batch · model-def-check) · domain(dict-batch · intake · approval) · api-client(fetch.ts · fragments/dict-batch.openapi.json · approvals 조각).
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- 스키마가 10만 행을 견디는지(COPY 가능한 평평한 칸 · (batch_id, n) 키셋 · 진행률 묶음 한 행), 0023이 데이터를 지우지 않는지 · 권한(GRANT) 좁힘이 맞는지.
- 분류(신규 / 동일 / 충돌 · 3방향 버전 충돌 · 보류 waitSame/waitDiff/pre)가 목업 rejudge와 같은 결과인지, checkItem 재사용으로 신청 · 반영 판정과 같은 함수를 쓰는지.
- 계약 조각 13 operation — x-perm(PERMS에 있는 id인지) · 쓰기 행위자 헤더 · 409 DICT_BATCH_CHANGED · 상한(20MB · 10만 행) 문구가 목업 576 · 585 · 1012와 같은지.
- fetch.ts multipart · blob 내려받기 · 본문 읽기 실패(F-435 · F-444)가 기존 호출을 깨지 않는지.
- F-396 · F-386 · F-418 처리.
- **조정자 판단(지적하지 않음)**: ① 파일 안 같은 이름 · 코드값 겹침은 ‘앞 행이 이김’(스트리밍) — 화면 차이는 105에서 판단. ② 업로드 x-perm = dict.view(목업 조회 전용 배너: 올려서 오류 확인 · 가이드 내려받기 가능, 고치기 · 신청 = dict.request). ③ error.import.blocked 문구 중립화는 F-966(103 · 303).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3101-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
