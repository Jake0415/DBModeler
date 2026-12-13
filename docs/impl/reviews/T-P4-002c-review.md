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
