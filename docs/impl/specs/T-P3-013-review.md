역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-013.md, 작업자 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-013-report.md, docs/impl/decisions/D-107*.md · D-106*.md, docs/arch/01-backend-architecture-v1.md §13(동시 편집 · 잠금 · 감사)
작업: T-P3-013 리뷰 1 — worktree t-p3-013, `git diff b6c8e35f..2eb5dfa8`
모델 · effort: gpt-6.2-sol · medium

## 볼 것
- 완전히 지우기 · 물리에 반영 RPC: 권한 · 담당 시스템 · 세션을 잠금 안에서 다시 보는지, 확정본 · 동결 · 보관 영역 거부, 같은 키 재응답, 중간 실패 되돌림, 편집 문서(Y.Doc)와 저장본(DB)이 어긋나는 길.
- 저장마다 버전 행 FOR NO KEY UPDATE: 교착 · 동시 편집 저장 지연 · 기존 잠금 순서와 충돌.
- role-changed: 권한이 바뀐 연결이 계속 편집할 수 있는 틈, 세션 회수와 사유 구분.
- 작업 완료 → 작업 중 자동 전환: 감사 · outbox 같은 트랜잭션, 재응답 · 되살리기 · 다시 적용에서 잘못 풀리지 않는지.
- 전체 되돌리기 알림: 받는 사람 · 본문이 011 · 701 계약과 맞는지, 열람 권한 없는 사람에게 가지 않는지.
- 시험 기대값을 바꾼 것(work-touch · batch.import)이 근거가 있는지(조정자 판단: F-805가 우선 — 지적하지 않음).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3013-, 파일:줄 · 문제 · 근거 · 제안. 14줄 이내.
