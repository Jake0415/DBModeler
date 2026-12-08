역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-CB1.md, followups F-590 · F-601 · F-608 · F-610 · F-635 · F-636 · F-638 행, docs/arch/01-backend-architecture-v1.md §13
작업: T-P2-CB1 리뷰 — 범위 `d4848b8...bfb1868`(worktree t-p2-cb1, 브랜치 Jake0415/t-p2-cb1). 계약 칸 보강(StdAlignResult.checkpointId · ModelImportHistoryEntry.ver/undoableHere · StdAlignRow.doc · StdAlignImport.warnings · W-UNREG cand · JUDGE_RULES_VER 3) + BE 채우기 + rules alignActions reqDoc + typecheck에 web.
모델 · effort: gpt-6.2-sol · medium
## 중점
- checkpointId: ydoc_checkpoints(seq = seqFrom-1, before_bulk) 행 확인으로 고르는 규칙이 실제 collab 시점 생성과 맞는지 — 경합(동시 묶음) · 0건 적용 · 시점 행 없음에서 틀린 시점을 돌려주지 않는지. 되돌리기 API(modelCheckpointsRestore)가 이 id를 그대로 받는지.
- undoableHere: 26 §8-1 취소 가능 조건(같은 버전 · 확정/결재 중 아님 · 이미 취소 안 됨 · status applied)과 ‘지금 버전’ 고름(catalog CUR_VER)이 맞는지, 권한 · 범위 밖 계정에 정보가 새지 않는지.
- doc: 진행 중 신청 문서 고름(같은 종류 · 이름 · 반려 안 됨 · 먼저 올린 것) — 범위 밖 문서 id가 새지 않는지(존재 숨김 원칙).
- rules alignActions reqDoc 판정 표 · W-UNREG cand(분해에서 못 찾은 단어만) · JUDGE_RULES_VER 3 재구축 영향.
- 계약 조각 · 생성물 · 구현 일치(api:check), 필수 칸 추가가 기존 소비자(web)를 깨지 않는지.
- 시험 강도: 통합 시험이 실제 DB 상태를 단언하는지, 통과만 하는 시험 · 숨은 skip.
- 조정자 결정(지적하지 않음): 계약 + BE를 한 작업으로 · web/worker 시험 고정값 두 곳 수정 허용 · 화면 연결은 다음 FE 작업.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPCB1-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
