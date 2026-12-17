# T-P6-R06 수정 3 — 요약 표시 Web Locks 직렬화 · 기한 뒤 보류 유지(높음 3, D-183)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
> 환경 주의: **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만** — 미만이면 기다렸다 다시 확인(최대 30분, 그래도 안 되면 실행하지 않은 파일을 보고). 시험 층 규칙(CLAUDE.md 속도 규칙 6) 우선 — trace:test · test:record 하지 않는다.

역할: FE(docs/impl/roles/fe.md) — apps/web. worktree t-p3-103, 브랜치 Jake0415/t-p6-r06 그대로(8417499f 위에 이어서 — checkout -B · -Reset 하지 않는다). 모델 **Codex gpt-6.3-astra · high · 수정 3**(D-153). 리뷰 전문: D:/project/DBModeler/docs/impl/reviews/T-P6-R06-review.md(‘재리뷰 2’). **결정 D:/project/DBModeler/docs/impl/decisions/D-183-r06-import-once-scope.md를 먼저 읽는다 — 그 범위를 넘지 않는다.**

## 고칠 것(막는 실패 3건 — D-183 방향대로만)
- **[TP6R06-RR2-01] 높음** apps/web/src/pages/standardize/importOnce.ts:33 — 두 탭이 미소비를 각각 읽고 둘 다 표시. → navigator.locks.request(이름 고정, exclusive) 안에서 읽기 · 기록 · 재확인을 한 번에. Web Locks 없는 환경은 지금 동작(최선 노력) 유지.
- **[TP6R06-RR2-02] 높음** importOnce.ts:35 — 쓰기 성공 뒤 재확인 읽기만 실패하면 첫 탭 · 다음 탭 모두 중립 문구, 읽기 실패에도 쓰기 시도로 목록 덮음. → 읽기 실패면 기록을 바꾸지 않고 중립 문구. 이 탭이 기록에 성공했으면(소비 확정) 재확인 실패여도 이 탭이 표시.
- **[TP6R06-RR2-03] 높음** apps/web/src/pages/model/phys/usePhysSync.ts:105 — 기한 10초에 보류를 풀면 서버에서 늦게 만든 기준에 그 뒤 편집이 섞임. → **기한이 지나도 보류를 풀지 않는다**: ‘물리 기준을 잡지 못했습니다’ + [다시 불러오기](새 요청, 이전 응답 무시) — 보류 중 편집 없음. 실패 응답(오류)은 지금처럼 보류 해제(서버가 기준을 만들지 않았으므로)인지 확인해 보고.
- 시험: RED → GREEN — 두 문맥 동시 진입(Web Locks 있음: 한 곳만 표시), 재확인 읽기만 실패, 읽기 실패 시 기록 불변, 기한 뒤 보류 유지 + 다시 불러오기 성공 시 해제. 기존 단언을 약하게 하지 않는다.

## 범위(쓰기 허용)
apps/web(src · test) — standardize/importOnce · StandardizePage · model/phys만. 금지: packages · apps/api · apps/collab · 목업 · docs · e2e.

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 · 관련 시험 파일>` · E2E s16 · s18(여유 메모리 5GB 이상일 때 — s18 ⑨는 R05 범위라 실패 그대로) — 통과 · 실패 · 건너뜀 수, RED → GREEN, 바꾼 파일 커버리지. 끝나면 커밋(기존 형식 + gpt-6.3-astra high · 수정 3)하고 worker_done.
