# T-P4-XLSP 수정 2 — 재리뷰 1 치명 1(TP4XLSP-01 일부 — 영역 id 없는 옛 행이 재계획과 겹치면 원문 노출)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-108, 브랜치 Jake0415/t-p4-xlsp(지금 fb37ebd6, 이어서 커밋). DB는 이 worktree 것만.
- 모델 claude-opus-5-5 · medium · 회차 수정 2. 제품 작업(보안 — 권한 누출).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 조정자 결정
- 옛 행(matches에 areaId 없음 · matches 없음 · 일치 영역을 확인할 수 없음)은 **항상 가린다**(숨김 안내 문구만). 계획을 다시 읽어 맞춰 보는 길을 없앤다 — 안전한 쪽으로 단순하게. 빈 목록에 every()가 참이 되는 경로도 없앤다.
- 조회자 본인이 올린 사람이고 지금도 모든 일치 영역을 볼 수 있어도 옛 행은 가린다(새로 검사하면 이름이 다시 보인다 — 이 동작을 보고에 적는다).

먼저 읽기: 수정 1 지시서 docs/impl/specs/T-P4-XLSP-fix1.md(없으면 scratchpad) · 아래 재리뷰 1 전문.

## 재리뷰 1 전문(gpt-6.2-sol · medium)
```
• 치명 1 · 높음 0 · 중간 1 · 낮음 0
  TP4XLSP-01 일부 해결. 새 행은 조회자의 열람 권한에 따라 가려지지만, 영역 ID가 없는 옛 행은 재계획과 조회가 겹치면 원문
  이 노출될 수 있습니다.
  [TP4XLSP-R101] 치명 · apps/api/src/model-imports/model-imports.service.ts:120
  문제 · 문제 행과 계획을 별도 쿼리로 읽어 옛 행에 새 계획을 적용할 수 있습니다. 새 계획의 일치 목록이 비어 있으면
  every()가 참이 되어 옛 행의 이름을 그대로 반환합니다.
  근거 · apps/api/src/model-imports/issue-view.ts:23 · docs/ux/26-erd-excel-import.md:233 R2-01
  제안 · 문제 행과 계획을 같은 스냅샷에서 읽고, 일치 영역을 확인할 수 없는 옛 행은 가리세요.
  [TP4XLSP-R102] 중간(후속) · apps/api/test/integration/model-imports.test.ts:339
  문제 · 업로드 파일과 일치 대상의 물리명이 같아 응답 전체에서 대상 물리명이 빠졌는지 검증하지 못합니다. 논리명만 일치하
  고 물리명은 다른 사례로 대상 물리명의 부재를 단언하세요.
  검증 · 단위 시험 40개 통과. API 통합 시험은 미실행.
```

## 고칠 것(RED → GREEN 증거)
1. apps/api/src/model-imports/issue-view.ts:23 — 위 결정대로. 단위 시험: 옛 행 + 빈 계획 일치 목록 · 옛 행 + 계획 없음 · 옛 행 + 조회자가 모두 볼 수 있음 → 모두 가림. 새 행(areaId 있음)은 수정 1 동작 그대로.
2. (같은 시험 보강) 통합 시험에 논리명만 일치하고 물리명이 다른 경우를 넣어, 가려진 응답 본문 전체에 대상 물리명 · 엔터티명 · 영역명이 없음을 단언.

## 범위(쓰기 허용)
apps/api/src/model-imports/* · apps/api/test(model-import* · import-excel*) · 처음 범위(packages/rules model-def-plan · apps/web import-excel) · (필요 시) openapi · api-client 생성물.

## 금지
apps/worker · 마이그레이션 · PERMS 변경 · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · npm run test:integration(바꾼 통합 파일 위주, 여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 수. 바꾼 파일 커버리지 80%.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2 · 재리뷰 1 치명 1.
