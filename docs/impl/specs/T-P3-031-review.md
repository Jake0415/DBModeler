역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-031.md, D-091(단언 약화 금지), D-094 6(실행되는 시험의 단언 · 태그 정확성은 막는 실패, 미구현 기능 fixme의 세부 보강은 그 기능 작업으로)
작업: T-P3-031 리뷰 — 브랜치 Jake0415/t-p3-031(끝 커밋 0fb81bd8). 볼 범위: `git diff main...Jake0415/t-p3-031`. worktree t-p3-031.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **통과 3행(BH-dictionary-003 · 215 · BH-approvals-174)의 단언 정확성** — 행 내용(docs/ux/behaviors 동작 목록 · 목업 문구)을 실제로 보는지, 존재만 · 넓은 정규식이 아닌지. 215는 작업자가 ‘사용처 탭 엔터티 목록’ 기대를 빼고 탭 숫자로 바꿨다 — 행 expected에 비춰 맞는지. 태그가 정확한지.
- **fixme 38행의 근거** — ‘P3 미룸’ 33 · ‘제품 결함’ 5가 정말 미구현인지(구현돼 있는데 fixme로 숨긴 행이 없는지). 근거 문구가 사실과 맞는지. 세부 단언 보강은 지적하지 않는다(D-094 6).
- **시험 없음 2행(BH-dictionary-068 · BH-approvals-055)** — 도달 불가 근거가 맞는지.
- **자료 준비** — e2e/fixtures/p3cov-data.ts가 API로만 만들고 정리하는지(DB 직접 insert 없음), 다른 시험으로 자료가 새지 않는지.
- **범위** — e2e/** 만인지, 029 · 030 파일을 건드리지 않았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3031-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
