역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12b.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-071-p2-g6-fix-waves.md(G6F12 행), 계약 조각 packages/api-client/contract/fragments/model-versions.openapi.json · catalog.openapi.json의 작성 상태(work) 부분(**조각 설명 = 구현 기준**), 설계 docs/arch/01-backend-architecture-v1.md §13.2(열람 범위), 목업 docs/ux/mockups/model.html의 작성 상태(‘작업 완료 표시’) 부분(목업 = 사양)
작업: T-P2-G6F12b 리뷰 — 범위 `735dff6...37d386d`(worktree t-p2-g6f12b, 커밋 a94c1d3 · 557df95 · 37d386d, 22파일 — apps/api/src/model-versions(work-state.ts · area-work.sql.ts · model-work-contract.ts · service · controller · sql · contract) · catalog(service · contract) · audit/kinds.ts · openapi + 시험, packages/api-client 조각 2 · 생성물 · 시험 1). 작성 상태(FB-3) BE: PUT …/work · 읽기 칸(work · tables · ownerName · reviewStep · submittedAt) · 감사.
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 10건 이내로.
## 중점
- **권한 · 열람**(가드 + 서비스 재검사): PUT …/work가 `model.edit` + 담당 범위 재검사를 서비스에서도 하는지, 권한 없음 403 · 볼 수 없는 영역은 존재를 드러내지 않는지. 작업자가 정한 것 — 지운 영역 · 없는 영역은 404가 아니라 기존 버전 경로 규칙대로 403 FORBIDDEN_SCOPE(지시서의 ‘404(지운 영역)’과 다름): 기존 `next` 등 같은 모듈의 응답과 정말 같은지, 조각 설명과 어긋나는지.
- **읽기 칸이 열람 범위를 넘지 않는지**(§13.2): `tables`가 호출자 열람 기준(작업본 · 확정본 · 결재 중 제출 사본은 볼 수 있을 때만 — snapshotDocAccess → canUserSeeDoc, 아니면 마지막 확정본 · 없으면 0)인지 — **볼 수 없는 작업본 · 결재 사본의 엔터티 수가 숫자로 새는 길**(치명 후보). `ownerName` · `reviewStep` · `submittedAt`이 볼 수 없는 결재 문서의 존재 · 단계 · 시각을 드러내는지. 목록 · 상세 · POST · PATCH 네 응답이 같은 계산을 쓰는지.
- **동시성 · 상태 전이**: `expectRev` 불일치 409 CONFLICT_STALE_REVISION(detail.work) · 잠금(FOR UPDATE) 순서 · 결재 중(review) · 확정(final) 버전에 대한 PUT 처리(LOCK_HELD · CONFLICT_STATE)가 조각 설명대로인지, done → done · doing → doing 같은 값 재전송의 처리, 버전 rev를 올리지 않는 것이 다른 낙관적 잠금(문서 저장)을 깨지 않는지.
- **질의 수**: 작업자는 ‘영역 수와 무관(판정 맥락 4 · 문서 + 이력 2 · 확정본 1 · 사본 1 · 체크포인트 1 · 갱신 1)’이라고 보고했다 — 목록에서 영역마다 도는 질의(N+1)가 있는지, 작업본 문서를 읽어 엔터티를 세는 것이 목록 쪽(page) 밖 영역까지 읽는지.
- **감사**: kind work · act · 대상 · 사유가 기존 감사 형식과 맞는지, 실패(403 · 409) 때 기록하지 않는지, 종류 표(kinds.ts) 변경이 다른 분류 칩 · 필터에 겹쳐 세어지지 않는지.
- **계약 조각 · 생성물**: 조각(catalog · model-versions)에 더한 스키마(WorkSt · WorkState · WorkReviewStep · 읽기 칸 필수)가 G6F12 계약(f5f172e)의 뜻과 같은지, 생성물(types.gen · operations.gen · openapi.json)이 명령으로 다시 만든 결과로 보이는지. **packages/api-client/test/model-work-fragment.test.ts의 BH-system-019 시험 한 건 고침은 조정자가 허용한 예외**다 — 단언이 느슨해지지 않았는지만 본다(네 칸이 WorkAreaFields와 같은 정의 · 필수, 기존 여덟 칸 그대로). 그 밖의 packages/* 손 변경(조각 · 생성물 · 그 시험 한 건 밖)이 있으면 막는 실패.
- **시험**: 통합(model-work.test.ts 16건)이 역할별 허용 · 403 · 409 · 열람 범위(TP2G6F12-01)를 결과로 단언하는지, DB를 직접 고쳐 상태를 만드는 준비가 실제 경로와 어긋나는지.
- 조정자가 아는 것(지적하지 않음 — followups로 올림): **알림 실제 발송 없음**(알림 저장소 · outbox 토픽이 없어 받는 사람 규칙 + 자리만 둠) · **저장 때 자동 기록(workTouch) 없음**(모델 저장은 collab이 함 — apps/api에서 못 닿음) · 큰 모델이 많은 시스템에서 목록의 작업본 읽기 비용 · 통합 RED를 구현 전에 돌리지 않음(위반 감지 확인으로 대신) · main(G6F15 · G6F11)을 아직 받지 않음 — 생성물은 병합 전에 다시 만든다 · kinds.ts 커버리지 57%(통합만 잰 값).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 보고는 50줄 이내(접두 TPG6F12B-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
