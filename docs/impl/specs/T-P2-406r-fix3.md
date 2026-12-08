역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 지시서 docs/impl/specs/T-P2-406r.md · T-P2-406r-fix1.md(원칙) · T-P2-406r-fix2.md, 리뷰 원문 docs/impl/reviews/T-P2-406r-review.md · T-P2-406r-rereview1.md · T-P2-406r-rereview2.md(모두 main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-406r 수정 3 — worktree t-p2-406r(마지막 c6fae9e)에서 이어서. 재리뷰 2의 치명 1 · 높음 3(TP2406r-R2-01 ~ 04)을 고친다. **새 작업자**(앞 회차 맥락 없음) — 위 문서로 경과를 파악한다.
모델 · effort: claude-opus-5-5 · **high** (수정 3)
## 조정자 원인 점검(수정 3 규칙)
- 사양 · 계약 · 크기 · 환경 · 의견 충돌이 아니다. 같은 두 영역에서 경합 빈틈이 회차마다 하나씩 다시 나온다: ① 보관(keep.ts flush · kept · 사본 삭제)과 문서 변경의 경합, ② 재대조 때 선택 다시 맞추기(띠 RecoverBand · 창 CompareDialog가 따로 계산).
- 원인은 **불변식 없이 경우마다 덧댄 구현**이다. 이번에는 덧대지 말고 아래 두 불변식으로 각 영역을 한 곳에 모은다.
## 할 일
1. **보관 불변식(R2-01)** — ‘보관됨 · 이동 허용 · 사본 삭제’는 **완료 시점의 문서 순번(rev) = 그 작업이 기준으로 삼은 순번**일 때만 성립한다.
   - flush · 사본 쓰기 · 순변경 0으로 인한 사본 삭제 모두 시작 순번을 기록하고, 끝났을 때 순번이 달라졌으면 최신 문서로 다시 보관(쓰기)한다 — 반복 상한을 넘기면 실패(이동 안 함 · 확인 창, 수정 1 원칙).
   - 온라인 ACK 대기 중에도 미확인 편집이 있으면 자동 보관이 예약되어야 한다(ACK 없이 세션이 닫혀도 편집이 남음).
   - keep.ts 안에서 이 판정을 함수 하나(예: `settledAt(rev)`)로 모으고, 이동 · 띠 · 토스트가 모두 그 결과만 본다.
   - 시험: 서버 기준값으로 되돌린 뒤 이동 → 사본 삭제 중 새 편집 → 이동 막힘 또는 최신 사본 보관 · ACK 대기 + 새 편집 + 세션 닫힘 → 사본에 남음.
2. **선택 다시 맞추기 불변식(R2-02 · R2-03)** — 순수 함수 하나(예: `reconcilePick(prev: {keys, lone}, prevRows, nowRows) → {keys, lone, released}`)를 만들어 **띠와 창이 같이 쓴다**.
   - 사용자의 기존 선택(keys + 관계만 지우기 lone)을 유지한다.
   - 바뀐 행이 있으면 그 행과, 그 행을 **다시 강제 선택하게 만드는 종속 묶음 전체**(양끝 엔터티 삭제 → 관계 등)를 함께 푼다.
   - released = 실제로 풀린 사용자 선택 수 = 안내 n. 창은 이 결과(keys + lone)로 초기화한다.
   - 시험: lone 선택 유지 + 다른 행 변경 → lone 그대로 · n 정확 / 양끝 엔터티 + 관계 선택 뒤 동료가 관계 수정 → 묶음이 풀리고 n ≥ 1 · 다시 고르기 전 적용에 그 관계 없음.
3. **띠 우선순위(R2-04, 603w 병합 회귀)** — 확정본을 온라인으로 열고 복구 사본이 있을 때도 603w 잠금 띠(#ban-lock)가 복구 띠보다 앞(기본 접힘에서 보이는 것)이 되게 한다. 오프라인 띠 유무와 무관하게 ‘잠금 > 복구’. 시험: 두 띠 동시 · 기본 접힘 → #ban-lock 보임.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양 · 목업과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-units.test.ts apps/web/test/model-recover-page.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-collab-units.test.ts apps/web/test/model-page.test.ts apps/web/test/model-confirm-wire.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 확인 · 수정은 Read/Grep/Write/Edit 도구로(이어 붙인 node -e · heredoc 명령은 거부됨).
- 커밋 메시지에 ‘수정 3 · opus high · TP2406r-R2-01 ~ 04’.
보고: 지적마다 고침 / 안 고침(근거) · 두 불변식을 모은 함수 이름 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
