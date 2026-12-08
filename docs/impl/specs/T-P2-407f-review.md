역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-407f.md, 결정 docs/impl/decisions/D-052-p2-407-web-scope-defects.md, QA 보고 docs/impl/reviews/T-P2-407-qa-report.md
작업: T-P2-407f 리뷰 — 범위 `9dfd67d...08c14c4`(worktree t-p2-407f, 브랜치 Jake0415/t-p2-407f). FE L2: S-07이 찾은 웹 범위 밖 표시 결함 D1 · D2 · D3 · D5 · D6 고침 + 단위 · 화면 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- D1 ~ D6이 목업(docs/ux/mockups/*.html + assets/app.js — 987 · 990 · 118 근처)과 같은 문구 · 동작인지. 403 FORBIDDEN_SCOPE에서만 범위 문구를 쓰고, 404 · 그 밖 오류 경로는 그대로인지.
- 존재 숨김: 범위 밖 시스템 이름을 웹이 알 수 없어 what을 ‘이 시스템’으로 쓴 판단(목업 990 이름 없을 때 형)이 맞는지. 범위 밖 시스템 이름이 어디로도 새지 않는지.
- D3 `?area=` 처리: 영역 → 시스템 고르기가 다른 권한 경로(편집 권한 없음 표시 · 403)를 우회하지 않는지.
- D5 josaM이 기존 josa 사용 화면을 바꾸지 않는지. D6 sysNames가 목록 도착 전 코드 표시 외에 깨지는 경우가 없는지.
- 시험 강도: 숨은 skip · 관찰만 하는 단언 없음.
- 조정자 결정(지적하지 않음): D4는 PERMS 기준(손대지 않음, F-541). S-07 E2E는 407 브랜치에서 407f 병합 뒤 돌린다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2407f-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
