# T-P5-952 · T-P5-G6F5 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-16 17:20) — 1142231e(952 a705f6e4 + G6F5)

치명 0 · 높음 2 · 중간 3 · 낮음 0

`main...1142231e`의 T-P5-952와 T-P5-G6F5 1차 리뷰입니다. 막는 지적 2건은 모두 T-P5-952에 있습니다.

**[TP5952-01] 높음 · [p4-g6s5-outputs.spec.ts:211](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/p4-g6s5-outputs.spec.ts:211)**  
**문제** — `LEGACY` 시드가 필수인 E2E를 활성화했지만, 기본 worktree `ci:e2e`는 기존 TEMPLATE을 복제합니다. `legacy`가 없는 TEMPLATE으로 실행하면 `LEGACY` 영역 조회에서 실패합니다. `e2e:db:prepare`의 변경은 main 관문에만 적용됩니다.  
**근거** — T-P5-952의 BH-outputs-008 활성화 요구와 [ci-e2e-lib.mjs:150](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/scripts/ci-e2e-lib.mjs:150).  
**고칠 방향** — 표준 worktree 실행 경로에서도 이 시험에 필요한 시드를 준비하고, 기존 기본 TEMPLATE으로 시작하는 실행을 검증합니다.

**[TP5952-02] 높음 · [p4-g6s5-outputs.spec.ts:224](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/p4-g6s5-outputs.spec.ts:224)**  
**문제** — `v1`을 선택한 뒤 선택지 문구만 검사합니다. 화면이 계속 `v2`를 읽거나 `v1` 기준 조회에 실패해도 통과할 수 있습니다. `#o-snap-err`는 `?snap=`으로 연 결재 사본의 오류 표시입니다.  
**근거** — BH-outputs-008은 결재 문서가 없는 확정본도 버전 번호별로 DDL과 같은 경로에서 읽을 것을 요구합니다. [outputs.json:77](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/docs/impl/trace/behaviors/outputs.json:77) · [OutputsPage.tsx:250](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/outputs/OutputsPage.tsx:250).  
**고칠 방향** — `v1` 선택 후 서버의 `basis=confirmed&ver=1` 응답이 성공하고 실제 기준 버전이 `1`인지 단언합니다.

**[TP5952-03] 중간 · [e2e-db-prepare-lib.mjs:339](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/scripts/e2e-db-prepare-lib.mjs:339)**  
**문제** — 공용 관문 TEMPLATE에 `LEGACY` 시스템과 영역이 항상 들어가고, 기존 `SEED_FIXTURES`에 지정한 `admin2`도 덮어씁니다. `system-p3cov`의 빈 시스템 목록 전제와 충돌합니다. 해당 시험은 현재 `fixme`라 즉시 실패하는 사례는 아닙니다.  
**근거** — [test-accounts.ts:125](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/packages/db/src/test-accounts.ts:125) · [system-p3cov.spec.ts:113](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/system-p3cov.spec.ts:113).  
**고칠 방향** — `legacy`가 필요한 시험에 시드를 한정하고, 호출자가 지정한 선택 시드를 보존하는지 검증합니다.

**[TP5952-04] 중간 · [p4-003-excel-import.spec.ts:267](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/p4-003-excel-import.spec.ts:267)**  
**문제** — BH-excel-import-052의 목록·집계·빠짐 단언은 구체적입니다. 신청 계획은 범위 밖 이름의 부재만 확인하므로 `items: []`이어도 통과합니다.  
**근거** — [excel-import.json:519](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/docs/impl/trace/behaviors/excel-import.json:519).  
**고칠 방향** — 신청 계획에 범위 안 `갑`의 `change` 항목이 정확히 한 건 들어가는지 단언합니다.

**[TP5952-05] 중간 · [p4-003-excel-import.spec.ts:214](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/p4-003-excel-import.spec.ts:214)**  
**문제** — BH-excel-import-003의 배너는 최신 기준본 ID·범위·건수를 확인합니다. 시각은 형식만, 이름은 같은 API가 반환한 문자열만 확인하므로 잘못된 시각이나 내려받은 사람 이름이 표시돼도 통과할 수 있습니다.  
**근거** — [excel-import.json:27](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/docs/impl/trace/behaviors/excel-import.json:27).  
**고칠 방향** — 기준본 응답의 `at`을 화면 형식으로 변환하고 시험 계정의 이름을 사용해 배너 문구를 비교합니다.

**G6F5** — 별도 지적은 없습니다. 빠짐 행은 범위 밖 행까지 포함한 마지막 파일 순번 뒤에 붙습니다. 통합 시험은 저장 순번 `1, 2, 3`, `rows_total = 3`, 범위 밖 행을 뺀 API 목록 순번 `1, 3`을 확인합니다. 화면에서 참조하는 파일 행 순번은 유지됩니다. 새 E2E 데이터는 화면·API와 기존 시드로 준비하며 직접 DB `INSERT`는 없습니다.

**검증** — `git diff --check`와 `dict-batch-judge.test.ts` 14개가 통과했습니다. 작업자 전체 시험과 DB 준비 시험은 임시 디렉터리 쓰기 및 하위 프로세스 실행 제한(`EPERM`)으로 전체 통과를 확인하지 못했습니다. 통합·E2E와 RED는 작업자 보고를 확인했으며 이 세션에서 재실행하지 않았습니다.

## 조정자 판정
- 높음 TP5952-01 · 02 → 952 수정 1(같은 브랜치 Jake0415/t-p5-g6f5, t-p3-106). 03은 01을 고치는 방식(시드를 필요한 시험에 한정)으로 함께 풀리면 같이, 아니면 followups. 04 · 05(중간)은 followups F-1716 · F-1717. G6F5는 지적 없음.
