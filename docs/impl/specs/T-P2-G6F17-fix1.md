역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F17-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F17.md(## 권한)
작업: T-P2-G6F17 수정 1 — 같은 worktree · 브랜치(t-p2-g6f17 · Jake0415/t-p2-g6f17, 마지막 942c699f)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F17-01(높음) — 통합 보기에서 이름 입력 칸을 연 채 서버 잠금이 걸려 `canEdit`이 false가 되어도 미리보기가 남는다(미리보기는 통합 보기 여부만 봄 — ModelPage.tsx 916 · EntityNode.tsx 209) | **고친다** |
| TPG6F17-02 · 03(중간) — 계정 전환 뒤 문맥 캐시 시험 · 메모 취소 뒤 다음 끌기 정상 저장 시험 | 넘김(F-727) — 고치지 않는다 |

## 고칠 것 — 01 한 건
- 미리보기는 **통합 보기 + 지금 편집할 수 있음(`canEdit`)** 둘 다일 때만 그린다. 입력 중에 잠금 · 권한 · 버전 상태가 바뀌어 편집할 수 없게 되면 그 순간 미리보기가 사라진다(입력 칸이 그때 어떻게 되는지는 지금 동작 그대로 — 건드리지 않는다). 판정은 한 곳에서(노드마다 따로 계산하지 않는다).
- 범위: ModelPage.tsx · canvas/EntityNode.tsx · canvas/NameAssist.tsx 중 필요한 줄 + 시험. 끌기(F-714) · 분해 · 문맥 캐시는 건드리지 않는다.

## 시험(실패하는 시험 먼저 — RED 확인 → GREEN)
- 통합 보기에서 엔터티 이름 칸을 열고 입력 → 미리보기 보임 → 서버 잠금(또는 편집 불가로 바뀜) → 미리보기가 사라진다. 속성 이름 칸도 한 건.
- 회귀 막이: 편집 가능한 동안의 미리보기 시험 10건 그대로 통과.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-` · 바꾼 파일 줄 커버리지 80%. E2E는 돌리지 않는다.
- 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

쓰기 범위: apps/web(+ 시험). packages/* · 목업 · e2e 금지.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
