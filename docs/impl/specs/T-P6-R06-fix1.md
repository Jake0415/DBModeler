# T-P6-R06 수정 1 — 가져오기 요약 한 번 표시의 소비 조건 · 탭 간 경합 · 물리 기준 생성 순서(높음 3)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
> 환경 주의: **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만** — 미만이면 기다렸다 다시 확인(최대 30분, 그래도 안 되면 실행하지 않은 파일을 보고). 시험 층 규칙(CLAUDE.md 속도 규칙 6) 우선 — trace:test · test:record 하지 않는다.

역할: FE(docs/impl/roles/fe.md) — apps/web. worktree t-p3-103, 브랜치 Jake0415/t-p6-r06 그대로(16a776fd 위에 이어서 — checkout -B · -Reset 하지 않는다). 모델 claude-opus-5-5 · medium · **수정 1**. 리뷰 전문: D:/project/DBModeler/docs/impl/reviews/T-P6-R06-review.md(조정자가 곧 옮김 — 없으면 이 지시서로 충분).

## 고칠 것(막는 실패 3건)
- **[TP6R06-01] 높음** apps/web/src/pages/standardize/StandardizePage.tsx:268 — 요약을 **표시하지 않은 방문도 소비**한다(맞는 imp가 있어도 from=import가 없으면 배너를 안 그리는데 목록 응답에 요약이 있으면 소비 표시). → F-017대로 **from=import이고 열람 가능한 배너에 짝 맞는 요약을 실제로 표시할 때만** 소비. 시험: 일반 방문 → 완료 링크 순서에서 요약이 나옴. RED → GREEN.
- **[TP6R06-02] 높음** :247 — 두 탭이 첫 응답 전에 같은 링크를 열면 둘 다 요약 표시(렌더 시점 미소비 판정을 ref에 고정). → 짝이 확인된 요약의 **표시 권한을 탭 간 한 곳에서만 획득**(예: localStorage 원자적 비교 · 표시 직전 재확인 + storage 이벤트, 또는 BroadcastChannel/navigator.locks 중 지원 범위에 맞는 것). 시험: 두 탭 응답 순서를 제어해 한 탭만 표시. RED → GREEN.
- **[TP6R06-03] 높음** apps/web/src/pages/model/phys/usePhysSync.ts:111 — 기준 생성 RPC를 기다리는 동안 편집 가능 → 첫 논리 편집 저장이 RPC보다 먼저 서버에 닿으면 그 변경이 물리 기준에 섞인다(expectHash: null은 기존 기준 유무만 확인, apps/collab/src/edit/reflect.ts:17은 실행 시점 서버 문서로 기준 생성). → **화면을 열 때의 저장본으로 기준을 확정**하도록 쓰기 순서 보장(예: 기준 확정 전 논리 편집 저장 보류 · 또는 열 때 문서 해시/버전을 함께 보내 서버가 그 시점 기준으로 — 서버 쪽 변경이 필요하면 apps/collab · api는 범위 밖이므로 FE 쪽 순서 보장으로 하고, 불가하면 보고). 목업 model.html:2924 · 02-flows §5.6.1. 시험: 기준 응답을 지연해도 첫 논리 편집이 반영 대기로 남음. RED → GREEN.
- 중간 04 · 05는 고치지 않는다(F-1774 · F-1775). s18 ⑨는 범위 밖(R05).

## 범위(쓰기 허용)
apps/web(src · test) · e2e/scenarios/s16* · s18*(준비 부분만, 단언 약화 금지). 금지: apps/api · apps/collab · packages · 목업 · docs.

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize apps/web/test/model-p3-015a.test.ts apps/web/test/model-p3-015a-page.test.ts <바꾼 · 새 시험>` · 메모리 5GB 이상이면 `npx playwright test e2e/scenarios/s16-import-standardize.spec.ts --workers=1` · s18도 같은 방식(⑨ 실패는 범위 밖으로 표시) — 통과 · 실패 · 건너뜀 수, RED → GREEN. 끝나면 커밋(기존 형식 + opus-5-5 medium · 수정 1)하고 worker_done.
