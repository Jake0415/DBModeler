역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-024.md, 결정 D-093(P2 G6 남은 실패) · D-091(단언 약화 금지) · D-094(6 — 실행되는 시험의 단언 · 태그 정확성은 막는 실패), 목업 docs/ux/mockups/model.html · dictionary.html · assets/app.js
작업: T-P3-024 리뷰 — `git diff 38136b01..9f1c4402`(38136b01은 main 병합). worktree t-p3-024. apps/web(pages/model — DictTab · useModelG · SystemView · sysLayout · Canvas · RelTool · physView · edits · ModelPage · docView · MemoNode) + e2e/behaviors/model-g6b02 · g6b03 · g6b06 + 단위 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- ‘시험 결함’으로 고친 E2E 기대값(084 · 102 · 114 · 138 · 157 · 167 · 175 · 188 · 189 · 212 · 215 · 099 · 141)이 목업 · 행 사양 근거인지 — 단언 약화(정규식 넓힘 · 위치 단언 제거 · toBeAttached 대체 등)가 아닌지.
- ‘제품 결함’ 고침(079 guard 문구 · 108 시스템 카드 · 범례 · 표 보기 닫힘 · 188 physFkMissing 순서 · 211 메모 작성자 · 391 캔버스 선택이 selAttr 유지)이 목업과 같은지, 다른 화면 회귀가 없는지, 메모 by가 model-doc 계약 밖 칸을 쓰지 않는지.
- 나눈 fixme 3(137 → 706 · 108 미준수 수 → 014 · 226 → 033)이 단언 하나씩만 나눴는지(나머지 단언은 실행), 태그 · 이유 · 맡을 작업 표기.
- 권한: 079 조회 전용 · 감사 역할 guard가 PERMS와 맞는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3024-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
