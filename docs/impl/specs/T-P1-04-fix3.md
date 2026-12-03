역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 원래 지시서 docs/impl/specs/T-P1-04.md · 수정 2 지시서 T-P1-04-fix2.md
작업: T-P1-04 수정 3 — 재동기화 중 스냅샷을 건너뛴 사용자의 회수가 옛 표 값과 같아질 때도 구독자에게 통지(TP104-27)
난이도: L4
모델 · effort: claude-fable-5-2 · max (L4 수정 2 이상 = Fable max)   회차: 수정 3
범위(쓰기 허용 경로): apps/api/src/common/sess-rev.listener.ts · apps/api/test/sess-rev.listener.test.ts · apps/api/test/integration/{tcp-proxy,sess-rev.propagation.test}.ts · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-04 · 브랜치 Jake0415/t-p1-04 · 직전 검토 SHA f7e71ed. npm install 금지. main은 그 뒤 T-P1-F083(scripts — trace:test가 통합 시험도 돌림, Docker 필요)이 병합됐다 — G1 전에 `git merge origin/main`(충돌 없을 것, scripts만).
권한 영향: 없음(회수 전파 정확성)
추적 ID: ARCH-13.6

앞 회차(재리뷰 2 — 막는 지적, 채택):
- [TP104-27] 높음 · sess-rev.listener.ts:222 · 379 — 재동기화 중 회수 알림이 오면 379행이 확인 질의 중인 사용자의 스냅샷(8)을 건너뛴다. 뒤에 DB 확인이 9를 돌려주면 align이 ‘옛 표 9와 같다’며 통지 전에 돌아가 — 표의 최종 값은 맞지만 구독자는 실제 회수 8 → 9를 놓친다. 설계 §13.6 · 수정 2 지시서: 재동기화 중 커밋된 회수도 구독자에게 전파. 고칠 것: stale(이 연결에서 아직 DB로 확인 안 한) 사용자의 표 값은 ‘알려진 값’으로 비교하지 않는다 — 확인 응답이 오면 **그 연결에서 마지막으로 확인한 값(또는 건너뛴 스냅샷 값)과 비교**해 다르면 통지, 아니면 이 연결에서 처음 확인한 값이면 통지(중복 통지는 구독자 쪽이 rev로 걸러 해가 없다면 허용 — 근거를 보고). 회귀: 옛 표 9 · 스냅샷 8 · 회수 9 → 표 9 · 통지 [9]. 수정 2의 사례(9 · 3 · 4 → 표 4 · 통지 [4] 한 번)도 그대로.
- **수정 3 뒤 조정자 원인 점검**: 같은 함수(재동기화 · 스냅샷 · 확인 질의 순서)에서 높음이 세 번째다(23 → 27). 이번 수정 보고에 **상태 표**(표 값 · 마지막 확인 값 · stale · asking × 사건: 알림 · 스냅샷 응답 · 확인 응답 · 확인 실패 · 재연결)를 넣고, 그 표의 모든 칸을 단위 시험 하나씩으로 덮어라(빠진 칸이 없다는 근거). 덮을 수 없는 칸이 있으면 구조를 바꾸는 쪽(예: 재동기화 중에는 표 갱신을 모아 두었다가 스냅샷 + 확인을 한 번에 적용하고 차이를 통지)을 제안해 보고 — 억지로 맞추지 않는다.
- 함께 고치면 좋음(막지 않음, 같은 파일): [TP104-28] 중간 · tcp-proxy.ts:111 · sess-rev.propagation.test.ts:259 — holding이 ‘질의를 포착’일 뿐 PostgreSQL이 rev = 3을 읽었다는 보장이 없음(회수가 먼저 커밋되면 stale 검사를 뺀 구현도 통과). 프록시가 대상 행의 rev = 3 응답을 받은 뒤 회수를 시작하고 rev = 4 알림까지 받은 뒤 전달. 못 하면 F-164로 남김.
- 고치지 않음: F-120(같은 사용자 대기 질의 합치기) · F-140 · F-141 · F-142.

완료 기준:
- TP104-27 회귀 RED → GREEN · 상태 표 칸별 시험 · `npm test` 통과 n · 실패 0 · 건너뜀 0 · `npm run test:integration` 3회 불안정 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0(DATABASE_URL 없이도)
- G1 요약: origin/main 합친 뒤 깨끗한 트리 `npm run trace:test` → `npm run test:record -- --task T-P1-04 --gate G1 --round 3 --model "claude-fable-5-2 · max"` → 요약 두 파일 커밋
금지: 범위 밖 파일 · npm install · package.json · lock · packages/* · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
보고: 완료 보고 형식 + ‘TDD 증거’ + 상태 표 + 지적별 `해결 — 어떻게 한 줄`. 사용 한도에 걸리면 WIP 커밋 + 남은 일 목록.
Placement: this machine (local), the user named it.
