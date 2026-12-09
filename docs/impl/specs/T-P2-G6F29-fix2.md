역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F29-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F29-fix1.md, 결정 D-089(덧붙임 1)
작업: T-P2-G6F29 수정 2 — 같은 worktree · 브랜치(t-p2-g6f29 · Jake0415/t-p2-g6f29, 마지막 df2157e4)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.
> 범위: 수정 1과 같음(apps/web · packages/rules/src/compliance.ts · apps/api/src/outputs · model-check.ctx.ts)과 그 시험. 계약 조각 · 생성물 · 잠금 파일 · PERMS · 마이그레이션 금지.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-03(높음 · 회귀) 표시 유효성 — worker stdJudge(std-judge.ts 133)는 연결 용어 없는 `ok` 표시를 무효로 보고 X-NA-RULE 등으로 다시 분류하는데, complianceOf는 원본 `ok`를 그대로 준수로 셈. 결재 기록이 수정 전(분모 제외)과 달라짐 | **고친다** — complianceOf에서 비대상 규칙 적용 **전에** 표시 유효성을 std-judge와 같은 기준으로 판정한다. **표시 자체로 판단할 수 있는 부분**(예: `ok`인데 연결 용어 id가 없음 → 표시 없음으로 취급)은 rules 한 곳에서 세 경로 모두에 적용. **사전 조회가 필요한 부분**(연결 id가 사전에 없음 · 삭제됨)은 F-788(P3) — 세 경로 모두 똑같이 안 봄. std-judge의 같은 판정 조각을 함수로 나눠 두 곳이 같이 쓰면 더 좋다 |
| R1-06(높음 · 회귀) ‘미준수’ 클릭 이동(firstBad, ModelPage 1387)이 집계와 다른 속성 판정을 씀 → 비대상으로 빠진 REG_DT가 있는 앞 엔터티로 이동 | **고친다** — 이동 대상 찾기도 집계와 **같은 속성 판정 함수**(rules)를 쓴다. 엔터티만 미준수인 경우는 그대로 F-787(P3) |
| R1-07(중간) 평가 대상 없음 — 화면 ‘미산정’ · 결재 기록 `?? 100` | 고치지 않음 → F-792(P3) |

## 시험(RED → GREEN)
- `ok` 표시 · 연결 용어 id 없음 · 비대상 규칙에 맞는 속성 → 세 경로(화면 compOf · 산출물 · 결재 기록 submitMetaOf) 모두 분모 제외로 같은 값. 통합 1건(결재 기록) 포함.
- 앞 엔터티에 비대상 REG_DT(표시 없음) · 뒤 엔터티에 실제 미준수 속성 → ‘미준수’ 클릭이 뒤 엔터티로.

## 검사
- `npm run lint` · typecheck(F-726 — 임시 tsconfig paths로 확인, 임시 파일 지움) · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 패키지 · 앱 시험>` · `npm run test:integration`(출력은 파일로 받아 `grep -a "Test Files\|Tests \|FAIL"`만)
- 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · 세 경로 대조 표 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
