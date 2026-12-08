역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 1 지시서 docs/impl/specs/T-P2-604f-fix1.md, 재리뷰 1 원문 docs/impl/reviews/T-P2-604f-rereview1.md, 결정 docs/impl/decisions/D-063-p2-604f-confirmed-snap-docid.md · **D-066-p2-604f-hidden-recover-copy.md(새 규칙)**
작업: T-P2-604f 수정 2 — 같은 worktree · 브랜치(t-p2-604f, 마지막 291c4e5)에서 이어서. 재리뷰 1(sol medium)의 막는 실패 4건.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정
- **02 · R1-01(치명 둘) → D-066 규칙으로 함께 푼다**: 열람 거부 때 복구 사본을 **지우지 않는다**. 거부 즉시 그 영역 · 버전 사본의 읽기 · 표시 · 비교를 사본 저장소 접근 함수에서 막고(이미 연 비교 상태도 비움, 새로 연 화면 · 다른 탭도 같은 판정), 사본은 Q-S2 보관 규칙 그대로 둔다. 거부된 세션의 새 사본 쓰기 차단은 유지. 수정 1의 삭제 호출(keep.ts 252 ~ 263)은 걷어 낸다. 시험: 거부 직후 복구 띠 · 비교가 사본을 읽지 않음 · 저장소에 사본이 남음 · 반려(편집 가능 회복) 뒤 다시 읽힘.
- **01(높음)** useSnapView.ts:28 — 확정본 사본 조회가 일시 오류(503 · 네트워크)면 ‘빈 사본’으로 캐시하지 않고 BH-model-008 기준대로 다시 시도한다(목록 조회와 같은 재시도 규칙). 404(확정본 없음)만 ‘열람 제한’으로 확정.
- **04(높음)** visible-doc.ts confirmingDocOf — 순서로 추측하지 않는다. 확정을 만든 문서 = 그 사본의 done 문서가 **하나뿐**이면 그것, 여럿이면 이력(hist)에 최종 승인으로 확정 전이를 남긴 문서가 하나로 정해질 때만 그것, 그래도 하나로 못 정하면 docId = null(링크 없음). 시험: done 하나 · 여럿 + 이력으로 식별 · 여럿 + 식별 불가 → null. (apps/api/src/model-versions/visible-doc.ts는 D-063 범위 예외로 계속 고쳐도 된다.)
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm-hidden.test.ts apps/web/test/model-recover-page.test.ts`(+ 고친 범위 시험 파일) · visible-doc 단위 시험 파일
- api를 고쳤으면 `npm run test:integration` 중 model-versions 관련 파일만
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 2 · opus medium · TP2604f-01 · 02 · 04 · R1-01(D-066)’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
