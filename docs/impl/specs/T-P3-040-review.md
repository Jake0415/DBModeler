역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-040.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-100-f1069-single-task.md, 목업 docs/ux/mockups/assets/app.js(688 · BH-dictionary-216), apps/api/src/dict/dict-usage.ts(가림 규칙 주석 15행)
작업: T-P3-040 리뷰 1 — git diff 877b6510..2f7c0d7e. worktree t-p3-040. packages(계약) · apps/api · apps/web · e2e(D-100 범위 예외).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 계약 DictUsage.docId(string | null): 하위 호환인가, approvals ApprovalLinkedReq.docId와 같은 모양인가, 생성물이 맞는가.
- **권한 · 가림**: 결재선 밖 사람에게 결재 중 행 · 문서 번호가 보이지 않는가(snapshotDocAccess). 볼 수 있는 문서 중 가장 최근 번호 고르기가 맞는가.
- 화면: 결재 중 줄 = 문서 번호(없으면 영역 v{n}), 확정본 v{n}이 목업 688과 같은가.
- e2e BH-dictionary-216 fixme 해제 · 단언이 실제 실패를 잡는가.
- 범위가 지시서의 세 곳 + 시험으로 한정됐는가.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3040-을 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
