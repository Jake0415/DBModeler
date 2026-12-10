역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-003-review.md(맨 끝 ‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-003-fix2.md, 결정 D-056 · D-077
작업: T-P3-003 재리뷰 2 — `git diff e3b4904f..bb7b962c`(수정 2만). worktree t-p3-003.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3003-R1-01: LoginPage onActorRefused가 셸과 같은 계정 전환 경로(recheckActor → switchIdentity)를 써서 캐시 유무와 상관없이 정체 epoch가 오르는지, 앞 계정 멱등 키 · 간직본을 복원 포트가 재사용하지 않는지, prevId 비교가 맞는지(signal 취소 포함). sessionIdentity.switchIdentity 분리가 applyIdentity의 기존 동작(셸 경로)을 바꾸지 않는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3003-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
