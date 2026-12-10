역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-010.md, docs/impl/followups.md의 해당 F 행(F-370 · 382 · 384 · 407 · 408 · 426 · 429 · 430 · 692 · 701 · 705 · 715 · 719), 목업 docs/ux/mockups/dictionary.html(335 · 784) · dict-grid.html(228), docs/ux/22-list-standard.md(85 L-3)
작업: T-P3-010 리뷰 — 010 커밋만: `git diff d7572d0d~1 d7572d0d`(본 작업) + `git diff b8ad02ea 5ffa86c4`(F-370 두 커밋). b8ad02ea · 07f72038은 009 합침이라 제외. worktree t-p3-010. apps/web(dict-grid · dict-history · dictionary) + 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- F마다 고친 동작이 목업 · 문서 근거와 맞는지, 회귀가 없는지(특히 F-715 ② 재시도 간격 1초 · F-719 분해 우선순위 · F-408 뒤로 가기 복원(계정 · 조건이 같을 때만, 다른 계정에 남은 상태가 보이지 않는지) · F-370 포커스 경합).
- 기존 시험 기대값을 바꾼 곳(fix4 R3-01 대기 한 줄 · fix5 ?·?_NO → CUST·CUST_NO · F-705 denyTextOf 전체 비교)이 근거 있는 변경인지 — 단언 약화가 아닌지.
- 시험이 실제 실패를 잡는지(RED 증거의 타당성).
- **조정자 판단(지적하지 않음)**: F-662(standardize) · F-715 ③ ~ ⑥ · F-701 R2-12 · F-692 ②③은 범위 밖으로 남김. worktree typecheck가 main 링크를 보는 환경 문제. E2E는 009 E2E 회차.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3010-, 파일:줄 · 문제 · 근거 · 제안. 12줄 이내. outcome: 치명 · 높음 0이면 succeeded.
