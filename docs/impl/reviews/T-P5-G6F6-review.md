# T-P5-G6F6 리뷰

## 리뷰 1 — gpt-6.2-sol · medium · 2165e434(e87a74de...2165e434)

치명 0 · 높음 3 · 중간 4 · 낮음 0

**[TP5G6F6-01] 높음 · 확정본에서 되살릴 때 기존 분류와 위치가 보존되지 않습니다.** `PRJ_M`의 확정본 분류를 `R`로 넣고 빌더를 실행하니 `M`으로 저장됐습니다. API가 확정본에서 가져오는 데이터에 분류와 좌표가 없어서, 작업본에 좌표가 남아 있지 않으면 기존 위치가 있던 엔터티도 새로 배치됩니다. 목업 276·280·289줄처럼 확정본의 분류와 전체·물리 보기 좌표를 전달하고, 분류나 위치가 비었을 때만 기본값을 적용해야 합니다. [import-build.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/import-build.ts:389) · [plan-context.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/model-imports/plan-context.ts:57) · [목업](D:/project/DBModeler/docs/ux/mockups/import.html:276)

**[TP5G6F6-02] 높음 · 다른 시스템 전용 사전 항목이 가져온 속성의 표준 상태에 반영됩니다.** `loadImportStd`는 대상 시스템을 받지 않고 사용 용어를 이름과 상태로만 조회합니다. 공용 사전 로더도 단어와 결재 중 항목을 시스템 범위 없이 읽습니다. 따라서 시스템 B에만 적용되는 용어로 시스템 A의 속성이 `ok`로 저장될 수 있습니다. 커밋의 대상 시스템을 판정 입력에 전달하고, 기관 공통과 대상 시스템 전용 항목으로 제한하는 조회를 DDL 리버스 점검과 공유해야 합니다. [std-est.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/model-imports/std-est.ts:70) · [judge-dict.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/src/judge-dict.ts:29) · [사전 목업의 범위 규칙](D:/project/DBModeler/docs/ux/mockups/dictionary.html:241)

**[TP5G6F6-03] 높음 · 긴 FK 사슬에서 가져오기가 실패합니다.** 하위 테이블부터 나열한 12,000개 테이블의 FK 사슬을 빌더에 넣었습니다. 배치를 끄면 테이블 12,000개와 관계 11,999개가 적용됐고, 배치를 켜면 `RangeError: Maximum call stack size exceeded`가 발생했습니다. DDL의 5 MiB 입력 한도는 이 길이의 사슬을 막지 않습니다. 명시적 스택으로 깊이를 계산하고, 목업의 순환 차단과 배치 순서를 유지하는 회귀 시험을 추가해야 합니다. [import-build.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/import-build.ts:269) · [DDL 입력 한도](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/domain/src/ddl-import.ts:18)

**[TP5G6F6-04] 중간 · 가져오기와 worker 재판정의 표준 상태가 달라질 수 있습니다.** 가져오기는 DDL 리버스 점검의 `stdMarkOf`를 그대로 사용합니다. 예를 들어 사전에 없는 `REG_DT`는 가져올 때 `unreg`로 저장될 수 있지만, worker는 물리명의 비대상 규칙에 따라 `na`로 판정합니다. 결재 중인 신규 용어도 worker에서 `req`가 될 수 있습니다. 목업의 세 가지 가져오기 상태와 worker의 비대상·결재 상태를 어떻게 맞출지 명시하고, 같은 입력으로 두 경로를 비교하는 시험을 추가해야 합니다. [std-est.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/model-imports/std-est.ts:62) · [std-judge.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/std-judge.ts:195)

**[TP5G6F6-05] 중간 · 커밋 트랜잭션 안에서 고유 논리명마다 단어 사전을 다시 구성합니다.** DB 조회 횟수는 속성 수에 비례하지 않지만, `decomposeName`이 호출될 때마다 단어 맵을 만들고 정렬합니다. 단어 5,000개와 미등록 논리명 10,000개의 분해만 따로 실행해 약 4.8초가 걸렸습니다. 같은 사전의 맵과 정렬 결과를 한 번 준비해 가져오기 묶음 전체에서 재사용해야 합니다. [std-est.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/model-imports/std-est.ts:65) · [dict-check.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/dict-check.ts:242)

**[TP5G6F6-06] 중간 · 배치 계약이 가져오기에서 산출하지 않는 표준 상태도 받습니다.** `std`가 없는 옛 본문은 계속 허용됩니다. 새 본문은 문서 상태 전체를 검사하므로 `ex`, `req`, `na`도 받아 속성에 저장할 수 있습니다. 선택 필드는 유지하고, `std`가 있을 때 `ok`, `comb`, `unreg`만 허용하도록 타입과 검사를 맞춰야 합니다. [batch-protocol.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/batch-protocol.ts:331) · [가져오기 표준 상태 타입](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/domain/src/ddl-import.ts:139)

**[TP5G6F6-07] 중간 · DB 카탈로그 가져오기의 엔터티 분류 표시가 바뀝니다.** `place: false`는 전체·물리 보기의 FK 배치를 막고 기존 가져온 테이블 보기의 격자를 유지합니다. 다만 공용 빌더는 DB 카탈로그 엔터티에도 `cls`를 써서, 모델 화면에서 비어 있던 분류 자리에 글자가 표시됩니다. DB 카탈로그 경로의 기존 분류 동작을 보존하고 격자와 분류를 함께 검증해야 합니다. [import-excel.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/collab/src/batch/kinds/import-excel.ts:87) · [import-build.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/import-build.ts:172) · [entityCls.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/panel/entityCls.ts:13)

`e87a74de...2165e434`에서 `[BH-import-021]`의 좌표 기대값은 목업 공식과 일치했고, 기존 분류·표준 상태 단언은 유지됐습니다. 2노드 순환, 자기 참조, 좌표가 있는 기존 엔터티를 함께 넣은 빌더 확인에서도 목업과 같은 좌표가 나왔습니다. [p5-104-import-ddl.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/behaviors/p5-104-import-ddl.spec.ts:681)

`git diff --check`와 worktree의 `model-doc`·API·collab 무출력 타입 검사에서 오류가 없었습니다. 루트 스크립트는 API·collab보다 먼저 `model-doc` 선언을 빌드하고, 새 타입은 기존 `index.ts`에서 내보냅니다. 작업자 보고의 오류는 worktree가 main의 이전 선언을 읽는 현상과 일치합니다. 병합 뒤 루트 `npm run typecheck`와 E2E 재실행은 이번 리뷰에서 확인하지 않았습니다. [package.json](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/package.json:30) · [index.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/index.ts:11)

## 조정자 판정
- 높음 TP5G6F6-01 · 02 · 03 → 수정 1(Opus medium, docs/impl/specs/T-P5-G6F6-fix1.md).
- 중간 TP5G6F6-04 ~ 07 → followups F-1727 ~ F-1730(06은 수정 1에서 같이 고치면 닫음).
