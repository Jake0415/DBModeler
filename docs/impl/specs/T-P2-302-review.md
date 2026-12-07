역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-302.md(끝의 ‘301 계약 변경 이어받기’ 절 포함), 결정 docs/impl/decisions/D-038*.md
작업: T-P2-302 리뷰 — 범위 `cf368b3...b07b4fb`(worktree t-p2-302, 브랜치 Jake0415/t-p2-302). 작업자가 같은 브랜치에 api-client 생성물 커밋을 더할 수 있다 — 생성물(packages/api-client/src/generated)은 보지 않는다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 보안 · 자원: 업로드 상한(파일 크기 · 압축 해제 합계 · 행 수 · 읽기 시간), zip 폭탄 · 중앙 디렉터리 속임 · 경로 조작, 스트리밍 SAX 읽기(xlsx-reader.ts)가 상한을 넘으면 즉시 멈추는지, 메모리 상한. multipart 받기(UploadReceiver 가드 — 전역 가드 뒤 · 멱등 인터셉터 앞)와 req.body 지문(modelImportFingerprintBody).
- 권한: 각 끝점의 권한 id와 영역 범위 검사(가드 + 서비스 재검사), 다른 영역 참조(asReference) 읽기 권한, packages/rules PERMS와 일치.
- 새 영역 적용(㉠): 한 트랜잭션 — 영역 · change_batches · ydoc_checkpoints seq 0 · ydoc_updates seq 1 · item_changes · 감사. catalog.areas 직접 INSERT(D-038 ㉠ 예외로 채택). 버리기 · 취소(영역째 30일).
- 기존 영역 적용 · 항목 단위 취소는 ModelApplyPort 미등록 → 409 CONFLICT_STATE(reason collab_apply_pending) — 403b 전까지 이 동작이 맞는지, 이음매 계약(apply/undo)이 충분한지.
- 계획(rules model-def-plan · model-def-check): 추가만 · 건너뜀 · 되살리기, 301 계약(ModelDefPlanView/viewPlan · importCommitGate · planSignature+basisChanges · logicalAlts/descAlts · intake.read · F-386 · F-388) 이어받기.
- worker 쪽 wake · jobs registry bind/unbind 훅이 기존 작업 실행을 바꾸지 않는지.
- 작업자 판단 ① ~ ⑨(SAX 직접 읽기 · CRC 불일치 = FILE_UNREADABLE · multipart 루트 등록 · draft에 sheets 저장 · asReference 기본 [] · 범위 밖 판단 = 올린 사람 · plan-context 두 벌 · areas 직접 INSERT · 영역째 취소에 restore 묶음 없음)은 조정자가 채택 — 틀린 근거가 있으면만 지적.
- 이미 넘긴 것(지적하지 않음): F-416 ~ F-421(감사 종류 · AttrInput 칸 · 숫자 아닌 길이 · plan-context 공용화 · collab 재생 mergeUpdates · undone_by), F-396.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2302-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
