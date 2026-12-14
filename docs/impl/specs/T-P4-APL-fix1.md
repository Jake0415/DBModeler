# T-P4-APL 수정 1 — 리뷰 1 높음 3(TP4APL-01 · 02 · 03)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: contract + be(+ 03에 한해 apps/web/test/fixtures.ts 시험 fixture 수정 허용). 제품 작업 — 회차: 수정 1, 모델 claude-opus-5-5 · medium.
- worktree t-p3-104, 브랜치 Jake0415/t-p4-apl(지금 734a6d10). DB는 이 worktree 것만. 다른 브랜치 병합 금지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(전문)
```
• 치명 0 · 높음 3 · 중간 1 · 낮음 0
  [TP4APL-01] 높음 · apps/api/src/audit/kinds.ts:126 · 공통표준 일괄 반영은 최종 승인 감사에 apply: queued를 남기고
  worker가 문서를 완료한다. 그래서 반영이 끝나도 마지막 승인 행의 docCompletes가 false이고 사전 반영 칩과 CSV 보충 문
  구가 빠진다. 실제 비동기 반영 완료를 마지막 승인과 연결하고 목록·필터·CSV를 함께 검증한다. 근거 BH-audit-005, 목업
  audit.html:55.
  [TP4APL-02] 높음 · apps/api/src/audit/audit-log.service.ts:116 · 모델 최종 재검사 실패 감사에는 단계가 없어 모델 확
  정 칩에서 빠진다. DA 승인 실행 취소는 반대로 취소 직전 문서 단계가 final이면 모델 확정에 잘못 포함된다. 감사 행위가
  일어난 단계로 목록·필터·CSV를 판정한다. 근거 목업 audit.html:55.
  [TP4APL-03] 높음 · apps/web/test/fixtures.ts:76 · 감사 fixture에 새 필수 필드 kinds, doc, docCompletes, purge가 빠졌
  다. 이 커밋의 생성 타입을 연결해 웹 타입 검사를 실행하니 TS2322가 재현됐다. fixture에 네 필드의 기본값을 채운다. 근
  거 OpenAPI AuditListItem 계약, G1 타입 검사.
  [TP4APL-04] 중간 · apps/api/test/integration/p4-202.test.ts:754 · 영구 삭제의 근거 번호 숨김 시험은 진행 중 문서만
  확인한다. 담당 밖 시스템의 완료 문서를 참조하는 경우를 추가해 감리 목록과 CSV 모두에서 근거 번호가 숨겨지는지 단언한
  다. 근거 D-144 ⑤.
```

## 고칠 것(각각 실패하는 시험 먼저 → RED → 고침)
- 01: 공통표준 일괄 반영(최종 승인 감사 apply: queued → worker가 문서 완료)에서 반영이 실제로 끝난 뒤 마지막 승인 행의 docCompletes · 사전 반영 칩 · CSV 보충 문구가 맞게 나오도록 — 문서 완료 상태를 조회 시점에 판정하거나 완료 감사와 연결. worker가 완료하기 전에는 사전 반영으로 보이지 않아야 함. 통합 시험으로 반영 전 · 후 목록 · 칩 필터 · CSV를 단언(apps/worker 코드는 바꾸지 말고 필요하면 보고).
- 02: 모델 확정 칩 · 단계 판정을 감사 행위가 일어난 단계(감사 행의 단계 기록)로 — 모델 최종 재검사 실패 감사는 포함, DA 승인 실행 취소는 문서 지금 단계가 final이어도 제외. 감사 행에 단계가 없으면 행위 종류로 정한 표를 쓴다. 목록 · 필터 · CSV 각각 단언.
- 03: apps/web/test/fixtures.ts 감사 fixture에 kinds · doc · docCompletes · purge 기본값(계약 AuditListItem대로). npm run typecheck가 전 workspace 통과해야 한다(웹 포함).
- 04(중간)는 followups F-1459로 넘김 — 손대지 않는다.
- 마이그레이션 금지(필요하면 orca orchestration ask).

## 검사(G1)
- npm run typecheck(전 workspace) · npm run lint · 바꾼 vitest(VITEST_MAX_FORKS=2) · 바꾼 통합 시험 파일(여유 메모리 5GB 이상). API를 바꾸면 npm run api:export · api:generate 결과 커밋. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
