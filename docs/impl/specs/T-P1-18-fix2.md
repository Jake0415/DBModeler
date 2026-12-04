역할: contract(인프라 스크립트 · 이미지 — T-P1-18과 같은 범위)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, .claude/skills/tdd-workflow/SKILL.md
작업: T-P1-18 수정 2 — 재리뷰 1의 높음 3건(TP118-13 · 14 · 15 = 앞 지적 01 · 04 · 07의 남은 부분)
난이도: L3
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2 (2026-12-04 모델 규칙 — 수정 3 전까지 medium)
worktree: t-p1-18(브랜치 Jake0415/t-p1-18) 그대로. 직전 검토 SHA: acea1df.
기준 문서: 원래 지시서 docs/impl/specs/T-P1-18.md(할 일 7 ⑨ · 완료 기준) · 수정 1 지시서 T-P1-18-fix1.md · docs/arch/03-infrastructure-design-v1.md §5.1 ~ 5.2 · §14

고칠 것(재리뷰 1 — 리뷰어 원문 요약):
1. **TP118-13 높음** (scripts/prod-compose-check.mjs:25) — SIGINT · SIGTERM으로 중단하면 실행 중인 시험 스택과 임시 비밀 폴더가 남을 수 있다. 동기 호출을 감싼 finally는 기본 신호 종료를 처리하지 못한다. → 신호를 이 실행이 만든 자원(started 표시가 있는 프로젝트 · 실행별 임시 폴더)의 정리 경로에 연결. 남의 자원은 여전히 건드리지 않는다(TP118-01 규칙 유지). 시험: 기동 전 중단 · 기동 중 중단 각각(정리 함수가 불리는지, 시작 안 한 프로젝트는 down 안 함).
2. **TP118-14 높음** (scripts/prod-lib.mjs:236) — `got[v.source]` 대입이 같은 원본 볼륨의 앞선 마운트를 덮어써, 같은 원본을 허용 범위 밖 대상에 추가로 마운트해도 통과한다. → 마운트 전체를 (원본, 대상) 쌍으로 대조. 시험: 같은 원본의 추가 대상 거부.
3. **TP118-15 높음** (scripts/prod-run-lib.mjs:427 · 624 · 651 · 758) — 권한 탐침 원문(`info.mountPerms`)이 기록 머리말에 그대로 들어가고, ⑦에서 만드는 일회용 평문 · SCRAM 검증값이 누출 검사에만 넘어가 실패 진단에 남을 수 있다. → 기록 메타데이터에도 공통 마스킹(maskSecrets) 적용, 일회용 비밀값을 출력 처리 전에 마스킹 목록에 등록. 시험: 콘솔과 기록 파일 둘 다에서 일회용 값 · 검증값이 가려짐.

고치지 않는 것: TP118-16 중간(잔여물 조회 실패를 0으로 판정) → 후속 F-200. 같은 줄을 건드리게 되면 함께 고쳐도 된다(보고에 적기).

완료 기준:
- TDD: 세 지적마다 RED(실패 확인) → GREEN. 바뀐 파일 줄 커버리지 80% 이상.
- `npm run lint` 0 · `npm run ci` 0. 기동 점검을 실제로 다시 돌려 기록(docs/impl/test-runs/) 갱신 — 신호 중단은 점검 스크립트 단위 시험으로.
- G1: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-18 --gate G1 --round 수정2 --model "claude-opus-5-5 · medium"` → 요약 커밋.
- api:verify가 생성 파일을 줄 끝만 다르게 다시 쓰면 `git diff --ignore-cr-at-eol --stat` 0 확인 뒤 `git checkout --`로 되돌린다.
금지: 범위 밖 파일 · npm install · main 병합 · push · 이미지 스캔 기준 변경(Q-8 사람 확인).
보고: 완료 보고 형식 + 지적별 처리(파일:줄 · 시험 이름) + TDD 증거 + 새 SHA.
