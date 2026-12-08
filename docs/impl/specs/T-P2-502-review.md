역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-502.md, 결정 docs/impl/decisions/D-048-p2-501-open-questions.md · D-055-p2-502-503-504-open-questions.md, docs/arch/01-backend-architecture-v1.md §13.3
작업: T-P2-502 리뷰 — 범위 `356f09f...250862c`(worktree t-p2-502, 브랜치 Jake0415/t-p2-502). BE(worker) L3: 판정 투영 worker — judge.scan(할 일 찾기 · decideTarget) · judge.build(한 기준 읽기 → stdJudge → 신선도 쓰기 · items 재판정) · judge_dirty 정리 · 깨우기(cron · 5초 주기 · LISTEN neodb_judge_wake · outbox dict.applied) + 단위 · 통합 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 한 기준 일관성: 원본(작업본 seq · 제출본/확정본 스냅샷 해시)과 사전 · 정책 세대를 같은 시점으로 읽는가(트랜잭션 · 스냅샷 격리). 읽은 뒤 바뀌면 judge-store 신선도 쓰기가 skipped로 막는가. 낡은 결과가 새 결과를 덮는 경로 없음.
- decideTarget 규칙표가 지시서 · D-048 · D-055와 같은가(머리 없음 · 규칙 판 · 원본 바뀜 · stale/failed/building · 세대 앞섬 + policy/type_map/* → full · 영향 항목 → items · 영향 0 → 세대만 fresh).
- 602 loadStdJudgeInput과 같은 입력(단어 · 용어 · 엔터티 용어 · 열린 신청 · 반려 제외 · 검수 기준 · dbms)인가 — 같은 모델에 두 경로 판정이 갈리는 곳이 있는지(검수 기준 check_ver 차이는 보고만).
- judge_dirty 정리가 처리 못 한 행을 지우지 않는가(경합: 정리 중 새 dirty 행).
- 작업 등록: singletonKey · 재시도 · 시간 제한, 깨우기 LISTEN 재연결 · 중복 깨우기 폭주 방지. writeJudgeRows 묶음 나누기가 한 트랜잭션 안에서 원자적인가.
- 권한: worker 내부라 권한 id는 없음 — DB 역할(neodb_app/worker)이 필요한 표에만 쓰는지.
- 시험 강도: 통합 14건이 실제 DB 상태를 단언하는지, 숨은 skip 없음. 커버리지 80% 미만(jobs/index.ts 60.6 · table-def-wake.ts 78.4)은 보고만.
- 조정자 결정(지적하지 않음): D-048 · D-055 결정, NOTIFY 트리거는 P6(F-557), 공유 dict reader는 F-558.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2502-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
