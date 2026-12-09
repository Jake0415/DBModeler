역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: G6F19 작업자 판정(아래 표의 근거), 결정 docs/impl/decisions/D-074*(엔터티 행 할 일 — MD-54) · docs/arch/01-backend-architecture-v1.md §13.2(문서 번호 열람), 목업 docs/ux/mockups/standardize.html · import-excel.html · assets/app.js(목업 = 사양)
작업: T-P2-G6B14 수정 2 — 같은 worktree · 브랜치(t-p2-g6b14 · Jake0415/t-p2-g6b14)에서 이어서. 먼저 `git merge --no-edit main`(충돌이면 멈추고 묻는다).
모델 · effort: claude-opus-5-5 · medium (수정 2 · 도구 작업 마지막 회차)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정 — 시험을 고친다(기대를 약하게 하지 않고, 사양에 맞춘다)
| 행 | 원인(G6F19 확인) | 고치는 방향 |
|---|---|---|
| standardize-043 | 결재선 밖 tmod에게 확정 문서 번호는 §13.2로 숨김 — 화면은 ‘결재 중입니다’ | 번호 대신 그 계정이 보는 문구(번호 없음)를 단언. 번호를 볼 수 있는 계정(결재선 · DA) 경우가 있으면 그 계정은 번호 단언 유지 |
| standardize-009 · 061 | 테이블명이 있어도 엔터티 용어 없는 엔터티 E-NAME 행을 할 일로 셈(D-074 · MD-54 우선) | 시험 데이터의 엔터티에 엔터티 용어를 맞춰 목업과 같은 할 일 수가 되게 하거나, 기대를 D-074 규칙 결과로. 어느 쪽인지 보고 |
| import-excel-056 | 부모 영역에 확정본이 없어 목업 Z-06 ‘확정본이 없어 참조할 수 없습니다’ → take false가 맞음 | 시험 준비에서 부모 영역을 **확정본이 있는** 상태로 만든 뒤(API로 신청 · 승인) asReference 동작을 단언. 확정본 없음 경우는 Z-06 문구 단언으로 따로 |
| import-excel-070 ① | 그사이 물리명만 바뀐 ‘기존나’는 논리명 일치로 이미 있음(목업 352 nameHit) → 추가 1개 | 기대를 1로(목업 근거 줄을 주석에) |
| import-excel-070 ② | ‘수정 번호 +1’을 버전 rev로 재는데, 구현의 버전 rev는 상태 전이에만 오르고 내용 저장은 오르지 않음 | 목업(app.js · import-excel.html 101 #xi-rev · 150 pinOf)에서 사용자에게 보이는 ‘수정 번호’가 무엇인지 확인해, **화면에 보이는 값**으로 단언한다. 목업이 보이는 값이 없으면 내부 rev 단언은 빼고 ‘가져온 내용이 다시 반영됨’을 결과(행 · 칸)로 단언. 화면이 목업과 다르면 고치지 말고 FE 몫으로 보고 |

## 범위
- e2e/behaviors/std-import-g6b14-*.spec.ts(+ 그 파일이 쓰는 도우미에 함수 더하기). apps/* · packages/* · 목업 금지. E2E에서 DB 직접 insert 금지.

## 검사
- `npm run lint` · Playwright: 여유 메모리 6GB 이상이면 위 행만 `-g`로 `--workers=1` 1번(main에 G6F19가 아직 없으면 BE 원인 실패는 그대로 보고).
보고 → `worker_done`: 행별 고친 줄 · 근거(목업 줄 · 결정) · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
