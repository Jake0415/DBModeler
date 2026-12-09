역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F19-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F19-fix1.md
작업: T-P2-G6F19 수정 2 — 같은 worktree · 브랜치(t-p2-g6f19 · Jake0415/t-p2-g6f19, 마지막 4e6542c3)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-01(높음 · 회귀) — liveLinks의 연결 재판정에 시스템 DBMS를 넘기지 않아 Oracle 기본값으로 판정, PostgreSQL에서 물리명 ROWID 같은 속성은 투영에선 T-WAIT인데 목록 재판정에선 P-RULE이 되어 문서 링크가 빠짐(std-align.service.ts 160 · worker judge/context.ts 163) | **고친다** — 투영(worker)과 같은 시스템 DBMS를 liveLinks의 판정 입력에 넘긴다. 통합 시험: PostgreSQL 시스템 · 물리명 ROWID 속성 + 진행 중 신청 → doc 있음 |
| R1-02(높음) — domain WRITES에 doc이 더해져, 배포 전에 성공한 엔터티 용어 적용을 같은 키로 재시도하면 400 | **넘김(F-750)** — 아직 운영 배포가 없어 ‘배포 전 성공 요청’이 생기지 않는다. 운영 배포 전 이전 판 호환 점검에서 확인 |
| R1-03(중간) — 연결 후보 한 건에도 전체 문서 · 사전 · 열린 신청을 다시 읽음 | 넘김(F-749에 더함) |

## 범위
- apps/api/src/std-align/ + 시험만.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/std-align` · 통합: std-align
- RED → GREEN 증거(R1-01). 시도는 3번 · 30분 안에서. E2E는 돌리지 않는다.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
