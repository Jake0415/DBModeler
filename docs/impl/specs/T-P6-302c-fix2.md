# T-P6-302c 수정 2 — 재리뷰 1 높음 1(같은 속성이 묶음에 두 번 — 서명 용어 불일치)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit).** **RED 확인은 시험으로 — 시험을 먼저 쓰고 실패를 본 뒤 src를 고친다(src를 잠시 끄거나 되돌리지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃의 node_modules 링크 · packages dist를 바꾸지 않는다. 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.**
> **통합은 파일 하나씩 여유 메모리 5GB 이상**(시작 직전 값을 보고).

역할: BE(apps/collab만). 회차 **수정 2** · 모델 claude-opus-5-5 · medium. packages는 바꾸지 않는다.
- worktree t-p3-102, 브랜치 **Jake0415/t-p6-302c 그대로**(48c7ae19 위). 리뷰 전문 docs/impl/reviews/T-P6-302c-review.md(재리뷰 1 RR1-01).

## 막는 실패 — [TP6302c-RR1-01] 높음 · apps/collab/src/batch/kinds/bulk.ts:178
todo를 만들 때(묶음 시작 시점) 읽은 `nowTerm`으로 서명을 비교한다. 같은 속성이 묶음에 두 번 들면 첫 항목이 T-A → T-B로 바꾼 뒤 두 번째 항목(set.term 없음 · T-A 서명)이 옛 nowTerm(T-A)과 비교해 통과 → `term=T-B`에 `sig.term=T-A`가 저장된다.
- **구조**: set.term이 없을 때 서명을 쓰는 곳(writeAttr · writeEntity)에서 **쓰는 그 순간 대상 맵(target)의 지금 `term`을 다시 읽어** sig.term과 같을 때만 기록한다(todo의 nowTerm에 기대지 않는다 — nowTerm 칸은 지우거나 다른 용도가 없으면 정리). set.term이 있을 때(그 항목이 용어를 바꾸는 경우)의 기존 sigFor 규칙은 그대로.
- 시험(apps/collab/test/bulk-sig-302c.test.ts — RED는 48c7ae19에서): 같은 속성 두 항목 — ① apply_term set.term T-B + sig(T-B) ② set.term 없음 + sig(T-A) → 결과 term T-B · sig.term T-B(② 서명은 쓰지 않음). 짝: ② sig(T-B)면 ②의 서명으로 갱신. 엔터티도 같은 짝.

## 고치지 않는 것
RR1-02(F-1886) · F-1875 · 1877 · 1878 · 1879 · 1860.

## 제출(G1 — 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/collab` · collab 통합 batch.bulk(5GB 이상) · bulk.ts 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`(RED 증거 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2 · 재리뷰 1 높음 1.
