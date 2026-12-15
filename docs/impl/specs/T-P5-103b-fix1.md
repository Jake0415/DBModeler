> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write(sed -i · node -e 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. Codex 업데이트 안내는 받지 않는다. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 의존성 추가 금지.

# T-P5-103b 수정 1 — 제3영역 하나의 준비 실패를 그 영역만 미루기(회귀)

역할: 공동 편집. worktree t-p3-108, 브랜치 Jake0415/t-p5-103b(커밋 d573a55b 위에 이어서).
- 모델 Codex Astra 6.3 · high(D-166) · 회차 수정 1. 리뷰 기록: docs/impl/reviews/T-P5-103-review.md(103b 리뷰 1 — 아래 요약이 기준).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 고칠 것(막는 실패 1)
**[TP5103-15] 높음(회귀)** apps/collab/src/batch/move-follow.ts:39 ~ 49 — 제3영역 하나의 문서 적재나 쓰기 차례 확보가 실패하면 이동 전체가 취소된다. 수정 전에는 그 영역만 refsLater로 남겼다(p5-103.move.test.ts:247). 참조별 준비 실패를 격리해 **그 영역만 refsLater로 미루고** 나머지 이동 · 참조 반영은 그대로 커밋한다. 이번에 넣은 잠금 순서 · 동시 커밋(TP5103-12 · 13)은 유지.
- 시험: 기존 p5-103.move.test.ts:247 시험이 다시 통과(RED → GREEN 증거) + 제3영역 2개 중 1개 준비 실패 → 성공한 영역은 refsFollowed, 실패한 영역은 refsLater.

## 고치지 않을 것
- [TP5103-16] 중간(move-run.ts:110 — 이전 버전에서 대상 커밋 뒤 참조 결과 감사 전 중단된 이동의 같은 키 재시도 복구) → followups F-1640. 고치기 쉬우면 함께 고쳐도 된다(시험 포함).

## 범위
apps/collab/src/batch/* · 그 시험. 금지: packages/* · 계약 · 생성물 · package.json · 잠금 파일 · apps/web · main 병합/push.

## 검사(수정 회차 = 실패했던 시험 + 고친 범위)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/collab` · p5-103 이동 통합 시험 파일. 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 시험 이름.

## 보고 → worker_done
고친 파일:줄 · 시험 이름 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + gpt-6.3-astra high · 수정 1 · 리뷰 1 높음 1.
