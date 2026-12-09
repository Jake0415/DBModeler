역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F11.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md · D-072-p2-g6-approvals-contract-gaps.md, 목업 docs/ux/mockups/approvals.html(447 · 481 ~ 510 · 886 ~ 906) · dictionary.html(목업 = 사양), 설계 docs/spec/da-feature-spec/30-metadata-design.md 168
작업: T-P2-G6F11 리뷰 — 범위 `9fa8430...819e70a`(worktree t-p2-g6f11, 브랜치 Jake0415/t-p2-g6f11, 26파일 · 커밋 6개). BE L3: 사전 · 결재 — ① usages(사용처) ② 사전 문서 영향 계산(docImpact — 응답 노출은 계약 뒤) ③ 반려 항목 자료 ④ 자기 승인 감사 + DA 승인 때 재검사 ⑤ 신청 충돌 409 + 신청 시점 경고 저장 ⑥ 판정 사유(worker rows.ts) ⑦ GET /api/v1/dictionary/check-context 구현.
모델 · effort: gpt-6.2-sol · medium
## 중점
- **권한 · 정보 노출(가장 중요)**: ① usages — `model.view` 범위 밖 시스템 · 영역의 사용처가 목록 · 건수 · 50건 잘림 표시 어디로도 새지 않는지(§13.2), 지운 영역 제외, 가드 + 서비스 재검사 ② check-context — `dict.request` 가드와 서비스 재검사, 범위 밖 시스템의 단어 · 신청 중 항목 · 다른 사람 바구니 정보가 실리지 않는지, 403 코드(FORBIDDEN_SCOPE 등)가 계약과 같은지 ③ docImpact — 호출자가 볼 수 없는 영역의 컬럼을 세지 않는지 ④ 반려 항목 이력(items · who · whoName · step)이 문서를 볼 수 없는 계정에 나가지 않는지.
- **결재 규칙**: DA 승인 때 재검사(apply.port recheck)가 최종 승인과 같은 잠금 · 같은 판정을 쓰는지, 재검사 실패 때 상태 · 단계가 그대로이고 이력 · 감사가 한 트랜잭션인지, 동시 승인 두 건에서 둘 다 통과하는 길이 없는지. 자기 승인 감사 종류 변경이 다른 감사 소비 코드를 깨지 않는지. 기존 시험 3건(MD-11 삭제 · TP2203-02 · R1-02)의 준비 순서를 바꾼 것이 원래 확인하던 것을 없애지 않았는지.
- **신청 충돌**: 409 CONFLICT_DUPLICATE가 ‘막음이 모두 같은 이름 신청 중’일 때만 나오는 것이 계약 · 목업과 맞는지, 섞인 경우 400이 맞는지. warnAtSubmit 저장(doc_items.after)이 공개 응답 · 반영 값에 섞여 나가지 않는지(publicAfter).
- **판정 사유(worker rows.ts)**: 테이블명이 있고 엔터티 용어가 없는 엔터티가 표준 맞추기 목록에 새로 나오는데 머리 건수(rules judgeCounts)는 그대로다 — 목록과 건수가 어긋나는 곳(화면 · API)이 어디인지, 사양(30-metadata-design 168)과 맞는지 줄 근거로. `link_basis_changed`를 ‘연결 표시가 있는 OK 행인데 물리명 ≠ 지금 용어 약어’로 추정하는 것이 틀린 양성 · 음성을 만드는 경우.
- **성능 · 안전**: usages 조회가 judge_refs 색인을 타는지(전체 훑기 · N+1), 큰 사전에서 check-context 응답 크기 · 쪽 한도, SQL이 모두 바인딩인지.
- **생성물**: openapi.json · types.gen · operations.gen이 api:export · api:generate 결과와 같은지(손으로 고친 흔적). dict-check-context-contract.ts 사본이 조각과 같은지 — G6F15(1711d6b)가 같은 조각 · 생성물을 바꿨으므로 겹침은 병합 때 조정자가 처리한다(지적하지 않음).
- 조정자가 아는 것(지적하지 않음): 응답 노출(impact · warnAtSubmit · final_unassigned · usages 항목 모양)은 G6F15 → G6F16에서 한다. BH-approvals-118 · 057 · 115 라벨 · FE 몫 행. 보강 E2E 파일은 커밋하지 않았다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 지적마다 [TPG6F11-nn] 심각도 · 파일:줄 · 문제 · 근거 · 제안. 50줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
