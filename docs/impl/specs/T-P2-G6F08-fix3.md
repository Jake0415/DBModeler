역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-rereview2.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F08-fix2.md
작업: T-P2-G6F08 수정 3 — 같은 worktree · 브랜치(t-p2-g6f08 · Jake0415/t-p2-g6f08, 마지막 0b66c888)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · **high** (수정 3)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로.**

## 조정자 판정 — 표 보기 판정 신선도(gridModel.ts)를 ‘도착 순서와 상관없이’ 맞게
| 지적 | 판정 |
|---|---|
| R2-01(높음 · 회귀) — 판정 기준 11이 ACK 11보다 먼저 오면 하한이 max(11, 11+1)=12로 고정돼 최신 판정 11도 계속 가려짐 · 재접속에서 원격 변경보다 그 판정이 먼저 와도 같음(gridModel.ts 43) | **고친다** |
| R2-02(높음 · 회귀) — 일괄 편집 뒤 실행 취소로 문서가 원래 값으로 돌아와도 새 하한을 요구해 다음 판정까지 ‘미등록’(gridModel.ts 40) | **고친다** |
| R2-03(중간) — 조회 키가 표준 표시 없는 이름 목록에 의존해 na → unreg · ACK 도착에도 재조회 보장 안 됨(AttrGrid.tsx 62) | **함께 고친다** — 하한이 걸린 행이 있으면 판정 재조회가 일어나게(키에 판정 입력 지문 또는 하한 해제 때 invalidate) |

## 설계 지침(이대로 하되, 더 단순한 같은 효과의 방법이 있으면 이유를 보고)
- 행마다 ‘판정 입력’(서버 판정이 보는 문서 칸 — s 등)의 **지문**을 둔다. 받은 최신 판정마다 그 판정 기준(srcSeq)을 함께 기억한다.
- 내 편집: 하한 = 그 변경의 ACK 순번(앞 판정 기준+1과 max 하지 않는다). ACK 전이면 하한 = 미정(로컬 표시).
- **이미 받은 판정도 다시 본다**: ACK가 오면 지금 가진 판정의 srcSeq ≥ 하한이면 바로 받아들인다(판정이 ACK보다 먼저 온 경우 — R2-01).
- 원격 변경: 그 변경을 받은 문서 순번을 알면 그것을 하한으로, 모르면 ‘그 변경을 본 뒤 처음 받는 판정’을 받아들인다(앞 판정+1 고정 금지).
- 실행 취소 · 다시 고침으로 판정 입력 지문이 마지막으로 받아들인 판정 때의 지문과 같아지면 그 행의 하한을 지운다(R2-02 — 그 판정을 바로 다시 씀).
- 시험(각각 RED → GREEN): ① 판정 먼저 · ACK 나중(같은 순번) → ACK 때 서버 값 ② ACK 먼저 · 판정 나중 → 서버 값 ③ 같은 상태값 재판정(REG_DT na → 대상 → 자동 na) → 서버 값 · [비대상] 거르기 포함 ④ 일괄 편집 뒤 실행 취소 → 바로 앞 서버 판정 ⑤ 원격 변경 뒤 다음 판정 → 서버 값 ⑥ 하한 걸린 상태에서 재조회가 일어남(R2-03).

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-g6f08-units.test.ts` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-grid-page.test.ts` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model`
- E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · 시험 ①~⑥ RED → GREEN · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
