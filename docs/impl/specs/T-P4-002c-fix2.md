# T-P4-002c 수정 2 — 재리뷰 1 높음 3(R01 · R02 · R03 — 01 · 03 · 04 남은 몫)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-101, 이 작업 브랜치 그대로(3e5bbc8c 위). 모델 claude-opus-5-5 · medium. 지시서 D:/project/DBModeler/docs/impl/specs/T-P4-002c.md · T-P4-002c-fix1.md 그대로. 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P4-002c-review.md(재리뷰 1은 아직 문서에 없음 — 아래가 전부).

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
```

## 고칠 것
- R01 · R02 · R03 리뷰 제안대로. R01: E2E는 이름 칸 표시 텍스트로 확인하고 초기 · 복원 약어를 각각 정확히 NOCS_N5로 단언(접미사 · 부정 단언으로 대신하지 않는다). R02: 구성 칸 편집이 이름 유지 상태를 바꾸면 전후 이름이 같아도 이전 상태를 기록 · 복원(단위 + 통합 시험). R03: 결재 대기 예외는 서버 이력으로 확인한 복원 값에만 — 다른 값이 함께 오면 거절(통합 시험).
- **E2E 실행**: 여유 메모리 5GB 이상일 때 p4-008-excel-import 파일만 --workers=1. worktree API · worker가 main dist의 @neodb/rules를 읽으면 수정 1처럼 임시 접합 후 지운다(main node_modules · dist는 건드리지 않음). 메모리가 계속 부족하면 실행하지 못했다고 보고(조정자가 병합 전 main에서 실행).

## G1
typecheck(임시 tsconfig) · `npm run lint` · 바꾼 경로 vitest(`VITEST_MAX_FORKS=2`) · 통합 p4-002b 파일 · E2E 위. 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 2`.
