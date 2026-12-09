역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F29.md, 결정 D-089(docs/impl/decisions/D-089-p2-g6f29-compliance-one-place.md) · D-074, 설계 30-metadata-design MD-54(168줄 부근)
작업: T-P2-G6F29 리뷰 — `git diff main...Jake0415/t-p2-g6f29`(커밋 43d017ae까지). worktree t-p2-g6f29.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- rules complianceOf의 MD-54 엔터티 판정이 설계 · D-074와 맞는지(용어 미지정 = 미준수 · term · reqDoc · ex = 준수 · 분류어 접미는 block일 때만). 속성 판정 · 분모가 바뀌지 않았는지.
- API outputs judgedModel(toDdlExtra + mergeExtra)이 worker 판정 · 화면과 같은 입력을 쓰는지 — 확정본 · 사본 경로에서 이중 병합 · 덮어쓰기 위험.
- 모델 화면 CompBar가 rules 함수를 같은 정책(defaultCompliancePolicy(system.dbms))으로 부르는지, 결재 신청 기록(submitMetaOf)과 값이 갈라지는 경로.
- 바뀐 통합 기대(outputs.test 284 · model-versions.test 347)가 사양에 근거한 변경인지, 기대를 약하게 한 곳은 없는지.
- 권한 영향 없음 확인(PERMS · 가드 변경 없음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F29-, 파일:줄 · 문제 · 근거 · 제안. 40줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
