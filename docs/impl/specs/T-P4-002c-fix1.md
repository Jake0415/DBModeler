# T-P4-002c 수정 1 — 리뷰 1 높음 4

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-101, 이 작업 브랜치 그대로(f814eb30 위). 모델 claude-opus-5-5 · medium. 지시서 D:/project/DBModeler/docs/impl/specs/T-P4-002c.md 그대로(범위 · 금지 같음). 결정 D-138.

## 고칠 것 (리뷰 1 — Sol medium)
- **TP4002c-01(높음)** packages/rules/src/dict-batch.ts:586 — 목업 5행을 정상 업로드하면 첫 판정이 파일의 '건수N5'를 계산 이름 '수량N5'로 덮어써 이름 불일치가 사라지고 suggestFix가 제안을 내지 않는다. 새 통합 시험은 업로드 뒤 DB를 직접 갱신해 이 상태를 만들어 실제 경로를 검증하지 못한다.
  - 첫 판정에서 **파일에 적힌 이름으로 불일치를 판정**하고(목업 excel-import.html:723), 실제 업로드 → 제안 적용(CNT_N5 → QTY_N5) → 되돌리기(CNT_N5 복원)를 **E2E로**(자료는 업로드 파일로, DB 직접 insert 금지) 확인한다. 통합 시험도 업로드부터 시작하게 바꾼다.
- **TP4002c-02(높음)** apps/api/src/dict-batch/dict-batch.service.ts:280 — 버전 1 W-3 복사 행: [ID 지우고 새 항목으로] → [기존 항목(W-3) 변경으로] → 두 번 되돌리기 → ID W-3 · 버전 null. 두 번째 작업이 @idVer를 지운다.
  - 최초 ID 삭제 작업을 되돌릴 때까지 원래 버전을 보존한다. 두 작업 연속 되돌리기 뒤 양쪽 행의 ID · 버전 · X-DUPID 시험.
- **TP4002c-03(높음)** apps/web/src/pages/excel-import/review.ts:223 · service.ts:320 — 제안 되돌리기로 건수N5 / CNT_N5 복원 → 길이 5→6 → 되돌리기 → 길이는 5지만 이름은 수량N5(@nameKeep가 길이 편집에서 지워지고 되돌리기가 이름을 다시 계산).
  - 구성 칸 편집 전의 이름 · 약어 · 자동 표시 · 이름 유지 상태를 함께 기록하고 되돌릴 때 복원한다. 시험.
- **TP4002c-04(높음)** service.ts:864 — 제안 적용으로 도메인명이 결재 중 신규 항목과 겹쳐 waitSame · waitDiff가 되면, 화면은 [실행 취소]를 보이지만 서버는 '결재 대기 행 값 변경'으로 건너뛰어 되돌릴 수 없다(excel-import.json:859 · rules dict-batch.ts:643).
  - 서버 이력과 일치하는 되돌리기 요청은 검증 뒤 처리한다. 회귀 시험.
- 참고: E2E [BH-excel-import-076] T-UNKWORD(p4-008-excel-import.spec.ts:298)는 기존 실패 — 이 수정 범위가 아니다(F-1395).

## G1
- 임시 tsconfig tsc(지난번 방법) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch apps/worker apps/web/test/excel-import-review.test.ts apps/web/test/p4-002b-excel-import.test.ts` · 통합 p4-002b-dict-batch · E2E p4-008-excel-import --workers=1(메모리 되면).
- 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 1`.
