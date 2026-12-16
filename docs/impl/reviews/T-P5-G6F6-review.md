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


## 재리뷰 1 — gpt-6.2-sol · medium · 772240b1

치명 0 · 높음 1 · 중간 1 · 낮음 0

- **TP5G6F6-01 안 고침** · 분류와 두 보기에 모두 위치가 있는 경우는 고쳤습니다. 물리 보기 위치만 있으면 기존 좌표가 덮어써집니다.
- **TP5G6F6-02 고침** · 반영과 DDL 리버스 점검이 같은 로더에서 기관 공통과 대상 시스템 전용 사전만 읽습니다. `system`을 생략하는 worker 재판정 등 기존 호출자는 이전과 같은 범위로 조회합니다. 통합 시험은 타 시스템 용어·단어 제외와 공통·대상 시스템 항목 포함을 검증합니다.
- **TP5G6F6-03 고침** · 명시적 스택으로 바꿨고, 12,000개 FK 사슬과 순환의 배치 좌표를 검증했습니다. 자기 참조 제외는 아래 시험 보완이 필요합니다.

**[TP5G6F6-RR1-01] 높음 · `packages/model-doc/src/import-build.ts:319`**  
확정본에 물리 좌표 `(910, 905)`만 있는 엔터티를 되살리면, 전체 보기 좌표가 없다는 이유로 기본 배치가 물리 좌표까지 `(60, 60)`으로 덮어씁니다. 실제 빌더에서 재현했습니다. 수정 지시서 1항에 맞춰 보기별로 좌표 유무를 확인하고 빈 위치만 채우는 방향이 적절합니다. 회귀 시험에도 물리 좌표만 있는 확정본을 추가해야 합니다. [import-build.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/import-build.ts:319) · [수정 지시서](/D:/project/DBModeler/docs/impl/specs/T-P5-G6F6-fix1.md)

**[TP5G6F6-RR1-02] 중간 · `packages/model-doc/test/import-build-g6f6.test.ts:193`**  
자기 참조가 있는 `A_M`은 이미 순환 관계를 통해 깊이 2를 얻습니다. 자기 참조 제외 조건을 제거해도 자기 참조가 더하는 후보 깊이는 0이라 기대 좌표가 그대로입니다. 자기 참조만 있는 엔터티의 깊이가 0인지 검사하면 제외 조건의 회귀를 잡을 수 있습니다. [import-build-g6f6.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/test/import-build-g6f6.test.ts:193)

참고로 `loadStdEst` 계획 미리보기에는 시스템 범위가 아직 적용되지 않습니다.

커밋 `772240b1`에서 `git diff --check`와 대상 단위 시험 18개가 통과했습니다. DB 통합 시험과 E2E는 작업자 보고를 확인했고 이번 재리뷰에서는 재실행하지 않았습니다.

## 조정자 판정
- TP5G6F6-RR1-01(높음 — 01을 덜 고침: 물리 보기 좌표만 있는 확정본을 덮어씀) → 수정 2(Opus medium).
- RR1-02(중간, 자기 참조 시험 보강)는 수정 2에서 같은 시험 파일이라 함께 해도 됨 — 안 하면 F-1731. loadStdEst 계획 미리 보기 시스템 범위 미적용(작업자 자진 · 리뷰 참고) → F-1732.


## 재리뷰 2 — gpt-6.2-sol · medium · 23560412

치명 0 · 높음 1 · 중간 0 · 낮음 0

- **TP5G6F6-RR1-01 고침.** 확정본에서 되살릴 때 전체만 있음, 물리만 있음, 둘 다 있음, 둘 다 없음의 네 경우를 시험합니다. 기존 좌표를 보존하고 빈 보기만 FK 깊이 배치로 채웁니다. [회귀 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/test/import-build-g6f6.test.ts:178)
- **TP5G6F6-RR1-02 고침.** 시험은 자기 참조 FK를 실제로 생성합니다. 깊이 계산에서 자기 참조 제외 조건을 빼면 `A_M`의 깊이가 0에서 1로 바뀌어 `y=60` 단언이 실패합니다. [회귀 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/test/import-build-g6f6.test.ts:204)

**[TP5G6F6-RR2-01] 높음 · `packages/model-doc/src/import-build.ts:172`**

- **문제**　지운 항목을 되살릴 때 전체 좌표만 남은 `PRJ_M`에도 물리 좌표 `(60, 1200)`을 새로 기록합니다. 그 결과 같은 깊이의 신규 `TMP_LOG`는 물리 보기에서 `x=60`에서 `x=460`으로 밀립니다. 목업 289줄은 되살린 항목의 전체 좌표 `x`가 있을 때 자동 배치 대상에서 제외합니다. 기존 시험은 이 사례에서 전체 보기만 확인합니다. [구현](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/import-build.ts:172) · [목업](D:/project/DBModeler/docs/ux/mockups/import.html:289) · [기존 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/test/import-build-g6f6.test.ts:148)
- **고칠 방향**　물리 좌표 누락만으로 자동 배치에 넣는 조건을 확정본 되살림에 한정합니다. 지운 항목을 되살리는 시험에 `PRJ_M`의 물리 좌표가 비어 있고 `TMP_LOG`가 물리 보기 첫 칸에 배치되는지 확인하는 단언을 추가합니다.

확정본의 빈 보기를 채울 때 보기별 `k`는 각 보기의 배치 대상에 초안 순서대로 적용됩니다. ‘맨 아래’ 계산은 전체 좌표가 보존된 엔터티를 포함해 목업의 `y + 260` 기준을 유지합니다. [배치 구현](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/import-build.ts:304) · [목업 배치식](D:/project/DBModeler/docs/ux/mockups/import.html:306)

커밋 `23560412`에서 `git diff --check`를 통과했고, Vitest 스레드 풀로 대상 파일의 18개 시험을 통과했습니다. E2E는 이번 재리뷰에서 실행하지 않았습니다.

## 조정자 판정
- TP5G6F6-RR2-01(높음 — 이번 수정이 만든 회귀: 지운 항목 되살림에 물리 좌표를 새로 써서 신규 엔터티가 밀림, 목업 import.html:289와 다름) → 수정 3(Codex gpt-6.3-astra · high, 모델 규칙).
- RR1-01 · 02 고침 → F-1731 닫음.


## 재리뷰 3 — gpt-6.3-astra · high · f424c0a3

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP5G6F6-RR2-01 고침.** `import-build.ts:172`에서 물리 좌표 누락만으로 자동 배치하는 조건을 확정본 복원에 한정했습니다. 목업 289줄과 일치하며, 이번 수정으로 인한 회귀는 발견하지 못했습니다.

- 지운 항목 복원 시 `PRJ_M`의 물리 좌표는 비어 있고, 신규 `TMP_LOG`는 물리 보기 첫 칸 `(60, 1200)`에 배치됩니다.
- 확정본 복원 네 경우 모두 기존 좌표를 보존하고 빈 보기만 채웁니다.
- `import-build-g6f6.test.ts:148, 180`의 회귀 시험이 두 동작을 직접 검증합니다.

**검증** — `git diff --check 23560412...f424c0a3` 통과. Vitest 대상 시험 2개 통과 · 실패 0 · 필터 제외 16, 종료 코드 0. E2E는 작업자 보고에서 22개 통과를 확인했으며 재실행하지 않았습니다.

## 조정자 판정
- 통과 → G6F6 브랜치 병합(G6F2 e87a74de 포함 — G6F2 리뷰 1 TP5G6F2-01은 BH-import-021이 G6F6으로 통과해 해소).
- 수정 3회 뒤 원인 점검: 세 번 모두 같은 함수(import-build 배치)에서 목업의 위치 보존 규칙(276 · 280 · 289줄)을 경우별로 맞춘 것 — 사양 · 계약 · 환경 문제 아님.

## 병합 · G4
- 99ec72a8 main 병합(G6F2 + G6F6) → G4 build · typecheck · lint · vitest(726파일 · 12441건) 모두 0 — 2026-12-16 19:27 통과 · push.
