역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 지시서 docs/impl/specs/T-P2-604f.md, 리뷰 원문 docs/impl/reviews/T-P2-604f-review.md, 결정 docs/impl/decisions/D-063-p2-604f-confirmed-snap-docid.md
작업: T-P2-604f 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-604f, 마지막 1b0653c)에서 이어서. 리뷰(sol medium)의 치명 2 · 높음 2.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 4건 모두 막는 실패(제출본 노출)
- 원칙 하나: **review-hidden(열람 거부)은 일반 편집 잠금과 다른 사건이다. 받는 즉시 그 영역의 제출본을 화면 · 메모리 · 캐시 · 복구 저장소에서 모두 걷어 내고, 확정본이 확인될 때까지 빈 캔버스.** 아래 네 곳이 이 원칙의 빠진 곳이다.
- **01(치명) docSource.ts:63**: review-hidden을 받으면 재조회 완료를 기다리지 않고 즉시 LIVE 결정을 버리고 세션 정리 · 빈 캔버스. 일반 `lock('review')`가 먼저 와도 review-hidden은 별도 신호로 처리해(같은 잠금 키로 무시하지 않음) 재조회를 다시 시작한다. 재조회 실패 → 빈 캔버스 유지 + 다시 시도.
- **02(치명) session.ts:573 · keep.ts**: review-hidden이면 미확인 편집이 있어도 일반 저장 실패로 보지 않는다 — 그 세션의 복구 저장을 멈추고, 예약 · 진행 중 쓰기를 취소 · 정리한 뒤 **그 문서의 복구 사본을 지운다**(제출본 기준본이 IndexedDB에 남지 않게). 열람 거부된 사용자는 그 제출본의 편집자일 수 없으므로 지워도 사용자 편집을 잃지 않는다는 근거를 보고에 적는다(편집자 = 신청자 · 결재선은 review-hidden을 받지 않음 — 확인).
- **03(높음) useSnapView.ts:92 · useConfirmCtl.ts:68**: review-hidden 때 그 영역의 제출본 사본(model-snap) · 결재 상세 질의를 취소하고 캐시에서 제거한다. 늦게 도착한 응답이 캐시를 다시 채우지 않음을 시험한다.
- **04(높음) visible-doc.ts:39(D-063 보완)**: docId는 ‘열람 가능 문서 우선’이 아니라 **그 확정을 실제로 만든 문서**(확정을 만든 결재 문서 — model_versions · 사본 행에 그 연결이 있으면 그것, 없으면 확정 시점에 step=done이 된 문서를 정확히 고르는 근거)로 정한다. 같은 사본에 여러 done · 회수 문서가 이어진 경우(model-versions.test.ts:315 · 328)에도 tview가 실제 승인 문서 URL로 연다. 확정을 만든 문서를 정확히 알 수 없으면 고치지 말고 `orca orchestration ask`.
- 05(중간 · 시험 강도)는 따로 세지 않지만, 01 ~ 03의 RED 시험은 **실제 review-hidden 닫기 신호 → 화면** 경로로 쓰고 조회 지연 · 실패 중 DOM, 세션 종료, 복구 저장소 비움, 캐시 비움을 단언한다(가짜 lock 주입만으로 끝내지 않음).
- 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · `npx tsc -p apps/web --noEmit` · npm run api:check
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm-docsource.test.ts apps/web/test/model-confirm-wire.test.ts apps/web/test/model-confirm-panel.test.ts apps/web/test/model-collab-units.test.ts apps/web/test/model-recover-units.test.ts apps/api/test/model-versions/visible-doc.test.ts`
- `npx vitest run -c vitest.integration.config.ts apps/api/test/integration/model-versions.test.ts`
- S-06: 604 브랜치 시나리오를 가져와 `npx playwright test e2e/scenarios/s06-confirm-lock.spec.ts --workers=1` 실행만(커밋 안 함 · 실행 뒤 지움) — ③ · ⑦ 결과 보고.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 커밋 메시지에 ‘수정 1 · opus medium · TP2604f-01 ~ 04’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거(파일별 실패 출력 한 줄씩) → worker_done.
