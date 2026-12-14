# T-P4-XLSP 수정 1 — 리뷰 1 치명 1(TP4XLSP-01 — 건너뜀 근거가 조회자 권한 재검사 없이 범위 밖 이름을 노출)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be + fe(이번 수정은 apps/api 응답 가리기가 중심)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-108, 브랜치 Jake0415/t-p4-xlsp(지금 8e6419ab, 이어서 커밋). DB는 이 worktree 것만(worktree-env.ps1 -Name 'Jake0415/t-p3-108' 로 이미 배정됨).
- 모델 claude-opus-5-5 · medium · 회차 수정 1. 제품 작업(보안 — 권한 누출).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: 처음 지시서 docs/impl/specs/T-P4-XLSP.md(없으면 scratchpad) · 아래 리뷰 1 전문 · docs/ux/26-erd-excel-import.md:233(R2-01 — 일치한 이름 · 링크는 열람 가능한 영역만, 못 보면 ‘열람 권한 밖의 업무 영역에 같은 이름이 있습니다’).

## 리뷰 1 전문(gpt-6.2-sol · medium)
```
• 치명 1 · 높음 0 · 중간 0 · 낮음 0
  [TP4XLSP-01] 치명 · apps/api/src/model-imports/model-imports.service.ts:115
  문제는 params.matches를 업로더의 열람 권한으로 생성한 뒤 현재 조회자의 권한을 다시 확인하지 않고 반환한다는 점입니다.
  묶음을 볼 수 있어도 일치한 다른 영역을 볼 수 없는 조회자에게 영역명·엔터티명·물리명이 노출됩니다. 기존 where와 msg에도
  같은 문제가 있습니다.
  근거는 docs/ux/26-erd-excel-import.md:233의 R2-01입니다. 문제 목록 응답에서 현재 조회자의 영역별 권한을 적용해 matches,
  where, msg 모두에서 범위 밖 이름을 숨기고, 업로더와 조회자의 권한이 다른 경우를 회귀 시험에 추가하세요.
  변경 단위 시험 36개 통과. 조회자 권한이 다른 경우는 코드 경로로 확인했으며 API 통합 시험은 미실행입니다.
```

## 고칠 것(RED → GREEN 증거 — 통합 시험)
1. apps/api/src/model-imports/model-imports.service.ts:115 근처 — 문제 목록(과 계획 결과를 내려주는 다른 응답 모두)을 내려줄 때 **지금 조회자**의 영역별 열람 권한(PERMS · 기존 열람 범위 함수 재사용)으로 EXISTING_SKIPPED의 params.matches · params.where · msg를 다시 만든다. 조회자가 못 보는 영역의 일치 항목은 hidden: true + 이름 · 물리명 · 영역명 비움, where · msg에는 숨김 안내 문구만. 저장된 원본은 바꾸지 않는다(응답에서만 가림).
2. 통합 시험: 업로더는 영역 X를 볼 수 있고 조회자는 X를 못 보는 경우 — 조회자 응답의 matches · where · msg 어디에도 X의 영역명 · 엔터티명 · 물리명이 없음을 단언(응답 본문 전체 문자열 검사 포함). 반대(둘 다 볼 수 있음)는 이름이 그대로. 업로더 본인 조회도 그대로.
3. 같은 문제가 있는 응답이 더 있으면(CSV · 내보내기 · 감사 등) 목록만 보고 — 이번 범위 밖은 고치지 않는다.
- packages/rules 변경은 처음 커밋 그대로 두고, 필요하면 최소한만.

## 범위(쓰기 허용)
apps/api/src/model-imports/* · apps/api/test(model-import* · import-excel*) · 처음 범위(packages/rules model-def-plan · apps/web import-excel) · (필요 시) openapi · api-client 생성물.

## 금지
apps/worker · 마이그레이션 · PERMS 변경 · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · npm run test:integration(바꾼 통합 파일 위주, 여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 수. 바꾼 파일 커버리지 80%.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시 · 같은 문제가 있는 다른 응답 목록. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 치명 1.
