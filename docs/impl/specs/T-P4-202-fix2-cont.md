# T-P4-202 수정 2 이어서 — 앞 작업자가 주간 한도로 멈춤

- 앞 작업자가 apps/api/src/approvals/approvals.service.ts · apps/api/test/integration/p4-202.test.ts를 고치다 멈췄다(커밋 전 변경이 worktree에 남아 있음 — R02 진행 중으로 보임, R01은 아직일 수 있음). **처음부터 다시 하지 말고** git diff로 남은 변경을 확인해 이어서 마친다. 아래 원래 지시서 그대로.

# T-P4-202 수정 2 — 재리뷰 1 치명 1 · 높음 1

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

- worktree t-p3-104, 이 작업 브랜치 그대로(62bf58a4 위 — main 다시 합치지 않음, 201과 함께 병합). 역할 be. 모델 claude-opus-5-5 · medium · 수정 2. 지시서 D:/project/DBModeler/docs/impl/specs/T-P4-202.md · C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P4-202-fix1.md. 결정 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/D-150.md.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 재리뷰 1 결과
```
• 치명 1 · 높음 1 · 중간 1 · 낮음 0
  T-P4-202 재리뷰 1 · 62bf58a4 · 수정 필요
  • 01 고침 · 결재 감사 행의 감리 범위를 연결된 문서의 시스템으로 판정합니다.
  • 02 고침 · 결재와 위임·사용자 변경이 같은 잠금 키를 사용하고, 결재는 잠금 뒤 판정 입력을 다시 읽습니다.
  • 03 일부 · 위임 종료 직후에는 403과 거절 사유를 반환하지만, 과거 위임 이력만 있는 문서의 존재도 드러납니다.
  • 04 일부 · 내보내기 API와 감사 기록을 추가했습니다. 내보내기 감사 기록의 열람 범위와 1만 건 초과 처리가 남았습니다.
  • 05 고침 · 허용 목록 검사가 D-147의 operation 8개를 정확한 이름으로 확인합니다.
  점검
  ① 목록·CSV 모두 auditScopeSql을 사용해 승인 완료 문서의 system_code를 확인합니다.
  ② 결재는 사용자 공유 잠금, 변경 경로는 같은 키의 배타 잠금을 업무 행 잠금보다 먼저 잡습니다.
  ③ 과거 위임 이력만으로 403 예외가 적용되어 일반 문서의 404 존재 숨김이 깨집니다.
  ④ audit.view 가드·서비스 재검사와 CSV 수식 시작 문자 =, +, -, @ 처리를 확인했습니다. 내보내기 자체 감사는 남지만 감리
  범위를 넘어 노출됩니다.
  ⑤ 기존 대리 거절 단언은 정확한 403·사유·상태 불변으로 강화했습니다. 추가한 일반 문서 검사는 정확한 404를 확인하지 않습
  니다.
  지적
  • [TP4202-R01] 치명 · apps/api/src/audit/audit-log.service.ts:162 · 전체 범위 사용자의 내보내기를 기관 공통 내려받기 기
    록으로 저장해, 담당 범위가 좁은 감리에게도 검색어와 결과 건수가 목록·CSV에 노출됩니다. R-12의 감리 범위에 맞춰 내보내
    기 감사의 열람 범위를 원래 조회 범위에 연동하세요. docs/ux/mockups/audit.html:52
  • [TP4202-R02] 높음 · apps/api/src/approvals/approvals.service.ts:981 · 위임 종료 후 새로 만들어져 대리인이 한 번도 열
    람할 수 없었던 문서도, 과거 원 담당자가 볼 수 있으면 403과 현재 단계를 반환합니다. 403 예외를 해당 문서의 실제 대리
    처리 맥락으로 제한하고, 그 밖의 요청에는 정확한 404를 검증하세요. docs/arch/01-backend-architecture-v1.md:325
  • [TP4202-R03] 중간 · apps/api/src/audit/audit-log.service.ts:152 · 필터에 맞는 기록이 1만 건을 넘으면 CSV에서 오래된
    기록이 잘리고, 파일에 누락 여부가 표시되지 않습니다. 목업의 필터 결과 건수와 일치하도록 전체를 내보내거나, 상한이 필
    요하면 잘림과 전체 건수를 명시하세요. docs/ux/mockups/audit.html:104
  커밋과 사양을 대조한 정적 리뷰입니다. 테스트는 재실행하지 않았습니다.
```

## 고칠 것
- **TP4202-R01(치명)** apps/api/src/audit/audit-log.service.ts:162 — 내보내기 감사 기록의 열람 범위를 내보낸 사람의 실제 조회 범위에 묶는다. 추천: 전체 범위 사용자(기관 관리)의 내보내기는 기관 관리 기록으로 남겨 감리 조회에서 제외(F-003과 같은 규칙), 범위가 좁은 사용자의 내보내기는 그 범위의 시스템 코드를 기록에 남겨 auditScopeSql이 감리 범위 ⊇ 그 범위일 때만 보이게 한다. 다른 방법이면 이유를 보고에 적는다. 시험(RED 먼저): 좁은 감리가 다른 시스템 · 전체 범위 내보내기 기록을 목록 · CSV 어디에서도 못 봄(검색어 · 건수 포함), 같은 범위 기록은 봄.
- **TP4202-R02(높음)** apps/api/src/approvals/approvals.service.ts:981 — 403 proxyDeny 예외를 실제 대리 맥락으로 좁힌다: 요청자가 그 문서의 현재 단계 담당자로부터 받은 위임 중 그 단계가 배정된 시점(또는 문서가 그 단계에 들어온 시점)에 유효했던 위임이 있을 때만 403 + 사유, 그 밖(위임 종료 뒤 새로 만들어진 문서 · 다른 담당자 문서 · 위임 이력 없음)은 정확한 404. 시험: 위임 종료 뒤 새 문서 → 정확한 404(상태 코드 · 본문 모양), 위임 기간 중 배정된 문서 → 403 · 사유 · 상태 그대로.
- R03(중간, CSV 1만 건 상한)은 하지 않는다(followups). 그 밖의 새 지적도 하지 않는다.

## G1
- npm run typecheck(임시 junction은 worktree 쪽에만, 방법 적고 지움) · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/api packages/api-client(idempotency-heartbeat 환경 실패는 수만 적음).
- 통합: p4-202 · audit-events · approvals*(여유 메모리 5GB 이상).
- 명령마다 통과 · 실패 · 건너뜀 수, RED→GREEN, 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.
