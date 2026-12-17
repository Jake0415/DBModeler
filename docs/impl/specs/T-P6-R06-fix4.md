# T-P6-R06 수정 4 — 기한 뒤 다시 불러오기 실패 시에도 보류 유지(재리뷰 3 높음 1, D-183)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
> 환경 주의: **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만** — 미만이면 기다렸다 다시 확인(최대 30분, 그래도 안 되면 실행하지 않은 파일을 보고). 시험 층 규칙(CLAUDE.md 속도 규칙 6) 우선 — trace:test · test:record 하지 않는다.

역할: FE(docs/impl/roles/fe.md) — apps/web. worktree t-p3-103, 브랜치 Jake0415/t-p6-r06 그대로(bd9fd267 위에 이어서 — checkout -B · -Reset 하지 않는다). 모델 **Codex gpt-6.3-astra · high · 수정 4**(D-153). 리뷰 전문: D:/project/DBModeler/docs/impl/reviews/T-P6-R06-review.md(‘재리뷰 3’ — 병합 전에 조정자가 옮김, 아래가 요지). 결정 D:/project/DBModeler/docs/impl/decisions/D-183-r06-import-once-scope.md. 난이도 L2.

## 고칠 것(막는 실패 1건 — 이것만)
- **[TP6R06-RR3-01] 높음 · 수정 3 회귀** apps/web/src/pages/model/phys/usePhysSync.ts:134 — 기한 초과 뒤 [다시 불러오기]가 실패하면 편집 보류가 풀린다. `run()`이 돌려준 `{ ok: false }`도 `if (result)`를 통과한다. 첫 요청이 서버에서 아직 처리 중일 수 있어(model-edit.service.ts:160 ~ 170 — 감사 실패 500은 롤백 확정이지만 RPC 전송 실패 503은 결과 불확실), 그 뒤 편집이 초기 물리 기준에 섞일 수 있다.
  → **기한 초과 뒤의 재시도가 실패(500 · 503 · 전송 오류 · 다시 기한 초과)하면 보류를 그대로 두고** ‘물리 기준을 잡지 못했습니다’ + [다시 불러오기]를 다시 보인다. 재시도가 **성공(ok: true)했을 때만** 보류를 푼다. 늦게 온 이전 응답은 지금처럼 무시.
  → 기한 전 첫 요청의 실패 처리(지금 동작)는 바꾸지 않는다 — 이번 범위는 기한 뒤 재시도 경로만.
- 시험(RED → GREEN): 기한 초과 → 재시도 500 → 편집 막힘 · 재시도 503 → 편집 막힘 → 재시도 성공 → 보류 해제.

## 재리뷰 범위
이 한 건과 고친 부분만. 다른 곳을 고치지 않는다(D-183 범위 고정).

## 범위(쓰기 허용)
apps/web/src/pages/model/phys/* · 그 시험. 금지: 그 밖 apps/web · apps/api · packages · 목업 · docs/* · package.json · e2e.

## 제출(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/src/pages/model/phys`(통과 · 실패 · 건너뜀 수, RED → GREEN 증거). E2E 없음. 끝나면 커밋(🐛 fix(web): … + astra-6.3 high · 수정 4)하고 `worker_done`(고친 위치 · 시험 · 지시 위반 자진 보고).
