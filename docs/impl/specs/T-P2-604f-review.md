역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-604f.md, 결정 docs/impl/decisions/D-061-p2-604-hidden-doc-wording.md · D-063-p2-604f-confirmed-snap-docid.md, 동작 목록 docs/impl/trace/behaviors/model.json의 BH-model-006 · 007 · 008
작업: T-P2-604f 리뷰 — 범위 `8f18db3...1b0653c`(worktree t-p2-604f, 브랜치 Jake0415/t-p2-604f). FE + BE 한 곳(D-063): 결재 중 제출본 누출 · 승인 확정본 사본 열기 · 사본 그리기.
모델 · effort: gpt-6.2-sol · medium
## 중점
- **권한 · 노출(가장 중요)**: review-hidden이 오면 제출본 내용이 DOM · 메모리 상태 · 복구 사본(keep.ts) · react-query 캐시 어디에도 남지 않는지. 다시 붙기(reconnect)로 제출본을 다시 받는 길이 없는지. 결재 중 · 반려 · 회수 사본이 목록 · 사본 API 경로로 열리는 길이 생기지 않았는지.
- D-063 visible-doc.ts: confirmed일 때만 step=done 문서 id를 주는지 · ‘가장 최근 done’ 선택이 그 사본을 만든 문서와 같다는 근거(같은 버전에 done이 여럿일 수 있는지) · 다른 kind 규칙 불변 · 통합 시험이 tview 기준으로 단언하는지.
- 문서 전환(useDocSource · ModelScreen): 공동 편집 세션 정리(destroy · close) 누수 · loading 중 이전 결정 유지 · 사본 메모리 문서가 편집 · 저장 경로를 타지 않는지(SNAP_RO) · session.ts review-hidden 처리(lock 'review') 경쟁.
- 시험 강도: RED→GREEN 근거 · 숨은 skip.
- 지적하지 않음: F-614 문구 · F-615(D-061 목업 문구) · S-06 ① · ② · ④ 문구 차이.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2604f-). 보고는 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
