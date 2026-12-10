역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-003-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-003-fix1.md, 결정 D-077(‘F-721 작업의 뼈대’) · D-056, D-091(단언 약화 금지)
작업: T-P3-003 재리뷰 1 — `git diff 674fc31a..e3b4904f`(수정 1만). worktree t-p3-003.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3003-01: LoginPage onActorRefused — 변경 409 → /auth/me 재확인. 다른 계정이면 보관 비밀번호 · setLoginActor · 캐시를 버리고 이동 + 안내, 같은 계정이면 변경 단계 안내, 확인 실패면 로그인 단계. 비밀번호가 메모리 · 저장소에 남지 않는지.
- TP3003-02: session/actor.ts actorRefused 공용 판별이 각 화면 규칙(apprRules · confirmRules · sysRules · areaRules · workRules · authError · iamError · dictionary · ddlRules · standardize · useImportFail · ImportUndo · OutputsPage · apiCheckpointPort)에서 **업무 409보다 먼저** 걸리는지, 빠진 쓰기 화면이 없는지(공용 클라이언트 밖 쓰기 포함).
- TP3003-03: lib/idempotency 계정 정체 epoch — 계정이 바뀌면 앞 계정의 멱등 키 · 간직본을 재사용하지 않는지, apiCheckpointPort 늦은 응답이 새 키를 지우지 않는지, standardize FlowState · OutputsPage epoch.
- 017(ModelPage · WorkPanel · workRules · ImportUndo · apiCheckpointPort · checkpointPort)과 겹친 줄이 한두 줄인지 — 병합 충돌 위험만 한 줄.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3003-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
