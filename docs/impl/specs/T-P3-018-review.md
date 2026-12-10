역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-018.md, 결정 D-091(단언 약화 금지) · D-094 덧붙임 1(BH-model-016), followups의 해당 F 행
작업: T-P3-018 리뷰 — 브랜치 Jake0415/t-p3-018(끝 커밋 3e0eafaf). 볼 범위: `git diff main...Jake0415/t-p3-018`. worktree t-p3-018. 목업 · UX 문서.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **F-860 ①**: 승인 용어 [반영] — 바뀐 대상이 없으면 창 없이 바로 반영, 있으면 적용 창(standardize.html 471 ~ 490). 창을 전제로 하던 불변식 시험 5건을 바꾼 것이 단언 약화가 아닌지.
- **F-860 ② · BH-approvals-162**: 용어 신청 본문의 area(F-729) — flow.ts 253 · 306 · StandardizePage 751.
- **BH-model-016**(model/stdSettle.ts · ModelPage.tsx 두 줄): 문구가 목업 그대로인지, 사용자 · 영역 · 버전별 한 번만, 편집 가능한 작업 버전일 때만. 권한 · 다른 사용자 결과가 섞이지 않는지.
- **F-606 폴링**(dataUpdateCount 기준 3초 · 최대 10회) · **F-626**(2,000건 초과 안내) · F-617 · F-604 · F-637 ② · F-760 · F-444 · F-772 · F-773 · F-774(diffRows 형식 — 목업 app.js 1780) — 각 F 행대로인지.
- 서버 결함으로 분류한 F-860 ③ ④(std-align 엔터티 행 request_term이 목록 actions ↔ 미리보기 not_allowed 불일치)와 손대지 않은 F(F-668 · F-707 · F-734 · F-812 · F-460 일부)의 분류가 맞는지.
- StandardizePage.tsx는 T-P3-022도 바꿨다(F-744 DefaultArea) — 겹치는 줄 · 병합 충돌 위험만 짚는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3018-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
