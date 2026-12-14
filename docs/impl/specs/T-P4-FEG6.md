# T-P4-FEG6 FE G6 전 묶음 — F-1426 · F-1435 · F-1448 · F-1404 · F-1406

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe. 제품 작업.
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-112, 브랜치 Jake0415/t-p4-feg6(main c4403e48). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/fe.md, 아래 followups 행과 각 행이 가리키는 리뷰 기록(docs/impl/reviews/), 해당 목업 docs/ux/mockups/*.html + assets/app.js, 결정 D-123 · D-146.

## followups 행(전문)
| F-1426 | [105 리뷰 1 TP4105-05] apps/web/src/pages/settings/perms/permsRules.ts:58 — 최종 승인 참고 문구에 ‘업무 검토 승인자도 최종 승인 불가’ 조건 빠짐 | 중간 | FE | P4 G6 전 |
| F-1435 | [105 재리뷰 1 R101] apps/web/src/pages/settings/perms/PermsTab.tsx:30 — 감리 감사 로그 ‘조회 범위’ 배지 도움말이 공통 문구(담당 시스템만). 실제는 기록 유형으로 거름(기관 관리 기록 제외) — 감사 로그 행 전용 도움말 | 중간 | FE | P4 G6 전 |
| F-1448 | [203 재리뷰 1 R02] apps/web/src/pages/import-excel/ImportExcelPage.tsx:89 — 영역 · 시스템 조회가 모두 403이면 영역 오류를 먼저 골라 서버가 준 시스템 코드를 놓침 | 중간 | FE | P4 G6 전 |
| F-1404 | [G4F3 리뷰 1 02] 오류 화면 셸이 권한 다시 읽기 전 낡은 권한 메뉴를 먼저 그림 | 중간 | FE 후속 | P4 G6 전 |
| F-1406 | [109f 보고 · D-146 ③] e2e/behaviors/p4-109-area.spec.ts:209 BH-model-497 — 엔터티 머리를 누른 뒤 정의 글자가 보이지 않음(모델 화면, 109f 범위 밖) | 중간 | 모델 화면 후속(FE) — main에서도 실패하는지 먼저 확인 | P4 G6 전 |

## 만들 것
- 행마다: 실패하는 시험 먼저(단위 또는 해당 E2E 파일, 태그 그대로) → RED 확인 → 고침 → GREEN. 목업 · PERMS(packages/rules can()) 기준, 하드코딩 금지.
- F-1426 · F-1435: 권한표 참고 문구 · 감리 감사 로그 조회 범위 도움말을 목업 · 실제 판정(rules 감사 범위)과 같게.
- F-1448: 영역 · 시스템 조회가 모두 403일 때 서버가 준 시스템 코드(scope)를 쓰는 쪽을 고른다(D-123 ⑤ — ?system= 은 scope · 담당 시스템 추가 요청).
- F-1404: 오류 화면 셸이 권한을 다시 읽기 전 낡은 메뉴를 그리지 않게(셸 부분만 — 표 밀도 · 테마 적용 코드는 T-P4-204가 손대는 중이니 건드리지 않는다).
- F-1406: BH-model-497 엔터티 머리 클릭 뒤 정의 글자 표시(모델 화면).
- 제품 결함이 서버(apps/api) 쪽이면 고치지 말고 보고.

## 범위(쓰기 허용)
apps/web(src/pages/settings/perms · src/pages/import-excel · 셸의 오류 화면 권한 다시 읽기 부분 · 모델 화면의 해당 부분 · test) · 해당 행의 e2e/behaviors 파일.

## 금지
apps/api · apps/worker · apps/collab · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 다른 FE 작업 파일: src/pages/mypage · 셸 표 밀도 · 테마(T-P4-204), src/pages/audit(T-P4-206).

## 검사(G1)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test(바꾼 부분 관련) · 바꾼 E2E 파일 하나씩 --workers=1(여유 메모리 5GB 이상).
- 바꾼 파일 커버리지 80% · RED→GREEN. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
행별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
