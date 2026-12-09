역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F28.md, followups F-698 · F-725(docs/impl/followups.md), 결정 D-074
작업: T-P2-G6F28 리뷰 — `git diff main...Jake0415/t-p2-g6f28`(커밋 55b730d8까지). worktree t-p2-g6f28.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(시험 도구 작업 — 시험이 사양을 바르게 단언하는지)
- 기대를 약하게 한 곳이 있는지: MD-41(템플릿 · 단계 문구 단언 제거 → P4 근거) · ST-R08(50% → 25%, 설계 MD-54 · D-074 근거 줄) · MD-36(DOM 행 수 → 건수 표시 · 스크롤 끝 행) · R-18.
- F-698 ⑤ 재배정(MD-07 · R-19 → P3, R-20 → P6)과 test.fixme 표시가 D-074 · 시험 단계 표와 맞는지, `docs/impl/trace/requirements.json` 재생성이 assign.json 변경과만 맞물리는지.
- F-725 ① support.ts submitBasket: 문서 번호를 POST 응답에서만 받는 방식 · ‘먼저 오는 것’ poll이 두 번 누르기 · 경고 확인 누락 같은 새 경합을 만드는지. 이 함수를 쓰는 다른 파일(model-g6b03 · s03 · s18)에 영향.
- F-725 ② openNewForm(목업 dictionary.html 116 #bk-newform) · basketChange의 #bk-n 대기.
- 시험 정리: restorePolicy finally가 본문 실패를 가리지 않는지, DB 직접 insert 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F28-, 파일:줄 · 문제 · 근거 · 제안. 40줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
