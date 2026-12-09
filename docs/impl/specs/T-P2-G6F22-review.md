역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F22.md, 결정 D-083, 목업 docs/ux/mockups/standardize.html 12 · 21 · import-excel.html 372 · 393 · 475(목업 = 사양)
작업: T-P2-G6F22 리뷰 — worktree t-p2-g6f22. 커밋 `728fa227`(`git diff 8f1f29bf..728fa227`).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- standardize.css(#rows select.sd-proc): 목업 .dx · .sd-proc와 같은지, 다른 화면 select에 새는지(전역 선택자).
- Preview otherUnusable: parentEntityId null인 other 부모 판정 · REF_OTHER_UNAVAILABLE 경고 why 문구 연결이 목업 475와 맞는지, 쓸 수 있는 부모(확정본 있음)를 잘못 막지 않는지, optimistic take · ImportExcelPage 236 기본 참조 저장에서 빼는 것이 서버 계획과 맞는지(서버가 ok false 행을 take로 받으면 어떻게 되는지).
- 시험이 결과(문구 · 체크 없음 · take 값)를 직접 보는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 40줄 이내(접두 TPG6F22-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
