# T-P6-R06 수정 2 — 요약 표시 권한 실패 경로 · 초기 물리 기준 요청 기한(높음 3, 수정 1이 만든 회귀)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
> 환경 주의: **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만** — 미만이면 기다렸다 다시 확인(최대 30분, 그래도 안 되면 실행하지 않은 파일을 보고). 시험 층 규칙(CLAUDE.md 속도 규칙 6) 우선 — trace:test · test:record 하지 않는다.

역할: FE(docs/impl/roles/fe.md) — apps/web. worktree t-p3-103, 브랜치 Jake0415/t-p6-r06 그대로(0efa964a 위에 이어서 — checkout -B · -Reset 하지 않는다). 모델 claude-opus-5-5 · medium · 수정 2. 리뷰 전문: D:/project/DBModeler/docs/impl/reviews/T-P6-R06-review.md(‘재리뷰 1’).

## 고칠 것(막는 실패 3건)
- **[TP6R06-RR1-01] 높음** apps/web/src/pages/standardize/importOnce.ts:49 — Web Locks 없는 환경: A가 저장소 표지를 남기고 60ms 대기 중 화면을 떠나면 요약은 소비됐는데 아무 탭도 표시 안 함. → 표시할 화면이 유효할 때만 소비, 선점이 취소되면 표지를 풀어 다른 탭이 다시 시도.
- **[TP6R06-RR1-02] 높음** importOnce.ts:43 — Web Locks와 저장소 모두 쓸 수 없으면 두 탭 모두 표시. → 공유 상태에 소비를 기록할 수 있을 때만 표시 권한, 또는 아래 단순 설계.
- **[TP6R06-RR1-03] 높음** apps/web/src/pages/model/phys/usePhysSync.ts:122 — 초기 물리 기준 요청이 응답 · 오류 없이 멈추면 편집 보류가 영영 안 풀림. → 취소 가능한 기한(AbortController + 시간 제한), 기한을 넘긴 늦은 응답은 보류 해제 뒤 기준에 섞지 않음(세대 번호 등).
- **단순한 설계 허용(권장 검토)**: 요약 표시는 from=import로 들어온 그 탭의 일이다. 들어오자마자 URL의 from=import 표지를 history.replaceState로 지우고(복제 탭 · 새로고침이 다시 표시하지 않음) 그 탭만 표시하면, 탭 간 잠금(navigator.locks · 저장소 표지)이 필요 없을 수 있다. 목업 동작(s16 BH-006 ‘한 번만’)과 맞으면 이쪽을 택하고 복잡한 경로는 지운다 — 선택과 이유를 보고.
- 시험: 각 항목 RED → GREEN(저장소 접근 · 기록 실패, 화면 떠남 중 선점, 응답 없는 요청 기한 · 늦은 응답 무시). 기존 단언을 약하게 하지 않는다.

## 범위(쓰기 허용)
apps/web(src · test) — standardize · model/phys 관련만. 금지: packages · apps/api · apps/collab · 목업 · docs · e2e(s16 · s18 단언 수정 금지 — 실행만).

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/<바꾼 · 관련 파일>` · E2E s16 · s18(여유 메모리 5GB 이상일 때 — s18 ⑨는 R05 범위라 실패 그대로 둠) — 통과 · 실패 · 건너뜀 수, RED → GREEN, 바꾼 파일 커버리지. 그다음 여유 메모리 5GB 이상이면 `VITEST_MAX_FORKS=2 npx vitest run apps/web` 전체 1회(실패는 단독 재실행으로 불안정 구분). 끝나면 커밋(기존 형식 + opus-5-5 medium · 수정 2)하고 worker_done.
