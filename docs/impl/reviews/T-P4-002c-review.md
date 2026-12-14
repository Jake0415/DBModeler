# T-P4-002c 리뷰


## 리뷰 1 (gpt-6.2-sol · medium, 커밋 f814eb30)
```
• 치명 0 · 높음 4 · 중간 0 · 낮음 0
  [TP4002c-01] 높음 · packages/rules/src/dict-batch.ts:586
  문제 — 목업 5행을 정상 업로드하면 첫 판정에서 건수N5를 수량N5로 덮어씁니다. 이름 불일치가 사라지고, suggestFix도 현재
  이름과 계산 이름이 같으면 제안을 표시하지 않습니다. 새 통합 시험은 업로드 후 DB를 직접 갱신해 이 상태를 만들므로 실제
  업로드부터 제안 적용까지의 경로를 검증하지 못합니다.
  근거 — docs/impl/specs/T-P4-002c.md:9, docs/ux/mockups/excel-import.html:723, apps/api/test/integration/p4-002b-dict-
  batch.test.ts:478.
  제안 — 첫 판정에서 파일에 적힌 불일치 이름을 검증에 사용하고, 실제 업로드부터 CNT_N5 → QTY_N5 → CNT_N5 복원까지 E2E로
  확인하세요.
  [TP4002c-02] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:280
  문제 — 버전 1인 W-3 복사 행에서 [ID 지우고 새 항목으로] → [기존 항목(W-3) 변경으로] → 두 번 되돌리기를 하면 최종 ID는
  W-3이지만 버전은 null입니다. 두 번째 작업이 @idVer를 지우고, 그 작업을 되돌릴 때는 이미 버전이 null이어서 기록을 다시
  만들지 못합니다.
  근거 — docs/impl/specs/T-P4-002c.md:9, docs/ux/mockups/excel-import.html:705, apps/api/test/integration/p4-002b-dict-
  batch.test.ts:243.
  제안 — 최초 ID 삭제 작업을 되돌릴 때까지 원래 버전을 보존하고, 두 작업을 연속으로 되돌린 뒤 양쪽 행의 ID·버전·X-DUPID를
  확인하세요.
  [TP4002c-03] 높음 · apps/web/src/pages/excel-import/review.ts:223
  문제 — 제안을 되돌려 건수N5 / CNT_N5를 복원한 뒤 길이를 5 → 6으로 바꾸고 다시 되돌리면, 화면은 이전 도메인명을 보내지
  않습니다. 서버는 길이 편집에서 @nameKeep을 지우고 되돌리기에서도 이름을 다시 계산하므로 길이는 5로 돌아가도 이름은 수량
  N5가 됩니다.
  근거 — docs/impl/specs/T-P4-002c.md:9, docs/ux/mockups/excel-import.html:705, apps/api/src/dict-batch/dict-
  batch.service.ts:320.
  제안 — 구성 칸 편집 전의 이름·약어·자동 표시·이름 유지 상태를 함께 기록하고 복원하세요.
  [TP4002c-04] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:864
  문제 — 제안 적용으로 바뀐 도메인명이 결재 중인 신규 항목과 겹치면 행이 waitSame 또는 waitDiff가 됩니다. 화면은 [실행 취
  소]를 표시하지만, 서버는 기록에 있는 이름인지 확인하기 전에 결재 대기 행의 값 변경으로 건너뜁니다. 작업이 이력에 남아
  있어도 되돌릴
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-101 · Retrieve and follow Orca task
  는 정적 검토로 진행했으며 git diff --check를 통과했습니다.
• [TP4002c-04] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:864
  문제 — 도메인명 제안 적용 후 행이 waitSame 또는 waitDiff가 되면, 화면에 [실행 취소]가 표시돼도 서버가 결재 대기 행의 값
  변경으로 건너뛰어 되돌릴 수 없습니다.
  근거 — docs/impl/trace/behaviors/excel-import.json:859, docs/ux/mockups/excel-import.html:705, packages/rules/src/dict-
  batch.ts:643.
  제안 — 서버 이력과 일치하는 복원 요청은 검증 후 처리하고, 제안 적용 후 결재 대기로 바뀐 행의 실행 취소를 회귀 시험에 추
  가하세요.
  끝
  └ Tip: You can get straight to your list of agents from a shell with codex agents.
  Worked for 7s • 2:45 PM
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-101 · Retrieve and follow Orca task
```

판정(조정자): 높음 4(첫 판정이 파일 이름을 덮어 제안이 실제 업로드에서 안 뜸 · 연속 되돌리기 버전 유실 · 구성 칸 편집 뒤 이름 복원 · 결재 대기 행 되돌리기) → 수정 1(medium). E2E BH-excel-import-076 기존 실패 → F-1395.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 3e5bbc8c)
```
• 치명 0 · 높음 3 · 중간 0 · 낮음 0
  • 01 일부 — 업로드 첫 판정이 건수N5와 D-NAMERULE을 보존합니다. 새 E2E는 오류 셀 선택자와 초기 약어 단언을 고쳐야 합니
    다.
  • 02 고침 — 087 → 088 → 두 번 되돌리기에서 원래 버전 1을 복원하고 두 행의 X-DUPID를 확인합니다.
  • 03 일부 — 길이 5 → 6 사례는 고쳤습니다. 구성 칸을 바꿔도 표시 이름이 같으면 되돌리기에서 원래 상태를 잃습니다.
  • 04 일부 — 결재 대기 행의 제안 되돌리기는 처리합니다. 서버 이력 확인이 요청에 함께 들어온 다른 값까지 허용합니다.
  ① 새 E2E는 업로드 → 제안 적용 → 되돌리기를 화면에서 수행하며 DB 직접 쓰기가 없습니다. 작업자는 메모리 부족으로 실행하지
  못했고, 재리뷰는 코드로 확인했습니다.
  ② 공통 시드의 건수 약어는 NOCS입니다. E2E는 NOCS_N5 대신 _N5 접미사와 QTY_N5가 아님을 확인해, 잘못된 초기 약어가 그대로
  복원돼도 통과할 수 있습니다.
  ③ 통합 086은 검증을 강화했습니다. 업로드 후 행을 직접 갱신하던 코드를 제거했고, 첫 판정의 CNT_N5와 오류 사유부터 QTY_N5
  적용 및 CNT_N5 복원까지 확인합니다.
  [TP4002c-R01] 높음 · e2e/behaviors/p4-008-excel-import.spec.ts:306
  오류 셀에는 aria-label이 있어 접근 가능한 이름이 건수N5와 일치하지 않습니다. 첫 검사에서 멈추므로 제안 적용에 도달하지
  못합니다. 복원 검사에도 같은 문제가 있습니다. 이름 칸을 지정해 표시 텍스트를 확인하고, 초기·복원 약어를 각각 NOCS_N5로
  단언하세요. 근거는 apps/web/src/pages/excel-import/ReviewStep.tsx:1031과 docs/impl/specs/T-P4-002c-fix1.md:9입니다.
  [TP4002c-R02] 높음 · apps/web/src/pages/excel-import/review.ts:224
  건수N5를 복원한 뒤 분류를 수량에서 건수로 바꾸면 표시 이름은 그대로입니다. 이때 화면이 이전 이름을 보내지 않고 서버도
  이름 유지 상태를 기록하지 않아, 되돌리면 분류는 수량으로 돌아가지만 이름은 수량N5로 다시 계산됩니다. 구성 칸 편집이 이
  름 유지 상태를 바꾸면 전후 이름이 같아도 이전 상태를 기록하고 복원하세요. 근거는 apps/api/src/dict-batch/dict-
  batch.service.ts:449와 docs/impl/specs/T-P4-002c-fix1.md의 03입니다.
  [TP4002c-R03] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:886
  결재 대기 행에서 서버 이력과 이름이 일치하면 같은 요청에 포함된 설명 등 다른 편집 가능 값도 결재 대기 제한을 통과합니
  다. 현재 시험은 설명만 따로 보낸 경우를 확인합니다. 결재 대기 예외를 서버 이력으로 확인한 복원 값에 한정하고, 다른 값이
  함께 들어온 경우를 시험하세요. 근거는 docs/impl/specs/T-P4-002c-fix1.md의 04입니다.
  git diff --check는 통과했습니다. 이 재리뷰에서 테스트는 실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-101 · Fetch Orca task brief
```

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 a6f96b44)
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • R01 고침. 086은 이름 셀의 표시 텍스트를 확인하고, 최초 판정·제안 적용·되돌리기의 약어를 NOCS_N5 → QTY_N5 → NOCS_N5로
    정확히 검증합니다. e2e/behaviors/p4-008-excel-import.spec.ts:307
  • R02 고침. 분류를 바꿔도 표시 이름이 같으면 화면은 이전 이름을 보내고, 서버는 이름 유지 상태를 기록해 복원합니다.
    apps/web/src/pages/excel-import/review.ts:225, apps/api/src/dict-batch/dict-batch.service.ts:454
  • R03 일부 고침. 이력과 일치하는 이름에 임의 설명·약어·선택을 섞은 요청은 차단합니다. 이 변경으로 정상적인 구성 칸 편집
    의 되돌리기도 막히는 회귀가 생겼습니다.
  [TP4002c-R04] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:262
  문제 — 분류가 수량인데 이름이 건수N5인 오류 행에서 길이를 5→6으로 바꿔 수량N6이 되고, 다른 신청에 같은 이름이 있어 결재
  대기로 바뀌면 [되돌리기]가 막힙니다. 화면은 이전 이름과 길이 5를 함께 보냅니다. 수정 전에는 이력의 이름이 일치해 처리됐
  지만, 이번 수정은 len이 있다는 이유로 행 전체를 건너뜁니다.
  근거 — docs/impl/specs/T-P4-002c-fix1.md:12의 구성 칸 편집 전 상태 복원 요구.
  제안 — 편집 전 구성 칸 값도 서버 이력에 남기고, 이력과 일치하는 복원 요청만 허용하세요. 구성 칸 편집으로 결재 대기가 된
  뒤 화면에서 되돌리는 회귀 시험을 추가하세요.
  076 T-UNKWORD 실패는 F-1395에 기록된 기존 결함입니다. 작업자 보고는 E2E 13건 통과·1건 실패이며 086은 통과했습니다. 이번
  재리뷰에서는 정적 검토와 git diff --check를 수행했으며, 테스트는 재실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-101 · Get task brief from Orca
```

## 재리뷰 3 (gpt-6.2-sol · high, 커밋 03fedae3)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • R04 고침. 길이·분류 편집으로 결재 대기가 된 행에서 화면이 보내는 되돌리기 값으로 이전 상태를 복원합니다.
  • R03 일부 고침. 설명·약어·선택 등이 이력과 다르면 거절하지만, 이력에 없는 이름이 섞인 분류 되돌리기는 여전히 처리됩
    니다.
  [TP4002c-R03] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:255
  서버가 이력에 없는 이름을 요청에서 먼저 지운 뒤 비교합니다. 이름 유지가 꺼진 행에서는 나머지 값이 맞으면 요청을 받아
  행을 변경합니다. docs/impl/specs/T-P4-002c-fix1.md:15는 서버 이력과 일치하는 요청만 허용합니다. 결재 대기 행은 이름
  을 제거하기 전 요청으로 검사하고, 분류 복원에 잘못된 이름이 섞인 경우 행이 그대로인지 통합 테스트로 확인하세요.
  [TP4002c-R05] 중간 · 후속 · packages/rules/src/dict-batch.ts:417
  분류 편집 전후에 수동 약어가 같으면 화면은 이전 분류만 보냅니다. 행은 복원되지만, 이전 이름이 기록된 이력 항목은 남
  아서 다음 되돌리기 검사에 사용됩니다. 결재 대기 예외로 복원할 때 검증에 사용한 이력 항목을 함께 제거하고, 약어가 그
  대로인 분류 편집 사례를 추가하세요.
  단위 테스트 75건과 git diff --check가 통과했습니다. 기존 086·087·088 단언은 그대로입니다. 통합·E2E는 재실행하지 않았
  습니다. 커밋 기록에는 통합 34건 통과, E2E 13건 통과와 기존 실패 1건(076, F-1395)이 보고돼 있습니다.
  GPT-6.2-Sol high · ~\orca\workspaces\DBModeler\t-p3-101 · Orca 작업 지시 확인하기
```

## 재리뷰 4 (gpt-6.2-sol · high, 커밋 9f92c12c)
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • R03 고침. 이름을 제거하기 전 요청을 맨 끝 이력과 비교합니다. 이력에 없는 이름이 섞이면 행과 이력이 그대로 유지됩니
    다. apps/api/src/dict-batch/dict-batch.service.ts:252
  • R05 고침. 수동 약어가 그대로인 분류 편집을 되돌리면 검증에 사용한 이력 항목이 제거됩니다. apps/api/test/
    integration/p4-002b-dict-batch.test.ts:747
  • 점검 ① 요청에 이름이 있으면 이력의 이름과 일치해야 결재 대기 예외가 적용됩니다. packages/rules/src/dict-
    batch.ts:343
  • 점검 ② 086은 기존 이름 복원 분기를 사용하고, 087·088의 ID 되돌리기는 새 이력 제거 조건에 해당하지 않습니다. 기존
    단언은 그대로입니다. packages/rules/src/dict-batch.ts:409, apps/api/src/dict-batch/dict-batch.service.ts:895
  [TP4002c-R06] 높음 · packages/rules/src/dict-batch.ts:420
  분류를 바꾸면서 자동 약어와 같은 문자열을 수동 값으로 저장한 뒤 이전 분류만 보내 되돌리면, 수동 표시가 남은 채 이전
  자동 표시를 담은 이력이 삭제됩니다. 규칙 함수 비교에서 직전 버전은 이력이 남아 약어를 명시한 후속 되돌리기로 자동 표
  시를 복구할 수 있었지만, 수정 4에서는 복구할 수 없었습니다. docs/impl/specs/T-P4-002c.md:10의 작업 전 자동 표시 복원
  요구에 맞춰, 일치한 이력 항목을 제거할 때 그 항목의 auto 값도 복원하세요.
  단위 테스트 79건과 git diff --check가 통과했습니다. 통합·E2E는 재실행하지 않았습니다.
  GPT-6.2-Sol high · ~\orca\workspaces\DBModeler\t-p3-101 · Orca 작업 지시 확인하세요
```

## 재리뷰 5 (gpt-6.2-sol · high, 커밋 4f55caa8) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  R06 고침. 4f55caa8에서 이전 분류만 보내 되돌려도, 꺼낸 이력의 약어 값으로 복원하고 자동 표시를 다시 켭니다.
  packages/rules/src/dict-batch.ts:422
  점검 결과, 이름 지정·약어 지정·약어 생략 분기 모두 제거한 이력의 약어와 자동 표시를 복원합니다. E2E 086·087·088의 기
  존 단언은 부모 커밋과 같습니다.
  규칙·API 단위 테스트 80건과 git diff --check가 통과했습니다. 통합 테스트와 E2E는 재실행하지 않았습니다.
  GPT-6.2-Sol high · ~\orca\workspaces\DBModeler\t-p3-101 · 오케스트레이션 작업 확인
```
