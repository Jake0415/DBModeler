역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-010.md
작업: T-P2-010 리뷰 — 범위 `main...a8c9140`(worktree t-p2-010, 5파일 96줄, 도구 작업 — 수정 2회까지)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 운영 initdb `--encoding=UTF8 --lc-collate=C --lc-ctype=C.utf8`가 한글 trigram · C 정렬을 함께 만족하는지, 다른 compose 설정(auth 인자 등)이 빠지지 않았는지.
- prod-locale 통합 시험이 compose 파일에서 인자를 읽어 되돌림을 잡는지(하드코딩 아님), 정적 시험(compose-prod.test.ts) 단언이 의미 있는지.
- api.Dockerfile seed-data COPY 경로가 런타임 seed 경로와 맞는지. 디렉터리는 T-P2-101이 만든다(병합 순서 101 → 010) — 이 의존 자체는 지적하지 않는다.
- INSTALL.md §7 기존 C 클러스터 안내가 데이터 손실 없이 정확한지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright · docker build. 읽기 · git diff · git show만(필요하면 compose-prod.test.ts vitest).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2010-). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
