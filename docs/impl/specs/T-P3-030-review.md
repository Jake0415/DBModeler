역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-030.md, D-091(단언 약화 금지)
작업: T-P3-030 리뷰 — 브랜치 Jake0415/t-p3-030(끝 커밋 837cfa19). 볼 범위: `git diff main...Jake0415/t-p3-030`. worktree t-p3-030.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **fixme 39행의 근거**: 각 fixme가 정말 제품 미구현(영역 정리 R_AREA · 모두 옮기기 R_BULK · 시스템 삭제/사용 중지 R_SYS · 시작 화면 R_START)인지 — 구현돼 있는데 fixme로 숨긴 행이 없는지(SystemPage.tsx · catalog API · mypage 확인). fixme 이유 문구가 정확한지.
- **단언 정확성**: fixme 시험의 단언이 목업(system.html W-6 · WC-15 · app.js areaActWhy 286 ~ 293) 문구 그대로인지, 약하게(존재만 · 넓은 정규식) 쓰지 않았는지. 통과 2행(BH-system-025 · PH-R02 태그)이 행 내용을 실제로 보는지 — 특히 025의 ‘?act=move|off 주소로도 창이 열리지 않음’ 단언이 의미 있는지.
- **자료 준비**: e2e/fixtures/area-admin-data.ts가 API로만 자료를 만들고 정리하는지(DB 직접 insert 없음), 다른 시험 파일로 자료가 새지 않는지.
- **범위**: e2e/** 만, model-g6b02.spec.ts는 태그만인지. 다른 동시 작업(029 · 031) 파일을 건드리지 않았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3030-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
