역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 3 지시서 docs/impl/specs/T-P2-604f-fix3.md, 재리뷰 3 원문 docs/impl/reviews/T-P2-604f-rereview3.md, 결정 docs/impl/decisions/D-066-p2-604f-hidden-recover-copy.md
작업: T-P2-604f 수정 4 — 같은 worktree · 브랜치(t-p2-604f, 마지막 941a306)에서 이어서. 재리뷰 3(sol high)의 치명 1건 + R2-01 남은 부분.
모델 · effort: claude-opus-5-5 · **high** (수정 4)
## 조정자 판정
- **R3-01 채택(치명)** store.ts:302 — 공유 표식(다른 탭용 막힘)의 **조회 · 시각 비교 · 조건부 삭제를 IndexedDB `readwrite` 트랜잭션 하나**로 묶는다. 그 사이 다른 탭이 새 표식을 쓰면 지우지 않는다.
- **R2-01 남은 부분 채택**: 해제 조건 = ‘표식이 기록된 시각 < 이 해제를 근거로 한 `edit` 요청을 **보낸** 시각’. 요청을 보낸 뒤 생긴 표식은 그 응답으로 지우지 않는다(위 트랜잭션 안에서 비교). 시각은 같은 기계의 단조 증가 값이 아니라 표식에 넣은 값끼리 비교하면 되므로 `Date.now()`로 충분하다 — 같은 ms면 지우지 않는 쪽(보수적)으로.
- 브라우저 HTTP 캐시: 해제 근거가 되는 `edit` 판정 요청은 `cache: 'no-store'`(또는 같은 효과)로 보낸다. api-client(`packages/*`)는 고치지 않는다 — web 쪽 호출 옵션으로 되면 그렇게, 안 되면 고치지 말고 보고(조정자가 계약 작업으로 넘김).
- 시험(RED→GREEN): ① 탭 A 해제 트랜잭션 진행 중 탭 B가 새 표식 기록 → 표식 남음 ② `edit` 요청을 보낸 뒤 기록된 표식 → 그 응답으로 지워지지 않음 ③ 요청 전 표식 + 새 `edit` 응답 → 지워지고 사본 다시 읽힘(기존 시험 유지). fake-indexeddb로 트랜잭션 겹침을 재현한다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
- 이번이 수정 4다. 수정 5 뒤에도 남으면 조정자가 자체 결정한다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model apps/web/test/model-confirm`(고친 파일의 시험 경로가 다르면 그 경로)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 4 · opus high · TP2604f-R3-01 · R2-01’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
