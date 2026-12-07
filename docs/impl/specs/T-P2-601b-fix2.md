# T-P2-601b 수정 2 (재리뷰 1: 높음 1 — TP2601b-01 남음)

같은 worktree · 브랜치. 모델 claude-opus-5-5 · medium.

## 막는 실패
- **TP2601b-R1-01**: modelVersionsGetSnapshot(model-versions.openapi.json:565 근처) · approvalsListSnapshotItems(:786 근처) 설명이 결재 권한자를 ‘문서 결재선에 포함된 단계’로만 적었다. packages/rules/src/access.ts:156 `onLine`은 `appr.da`를 결재선 포함 여부와 상관없이 검사하고, 결재선(line)이 기록되지 않은 문서면 `appr.final`도 검사한다. 이 조건을 **onLine 코드 그대로** 단계별로 문장에 옮긴다(appr.da · appr.biz · appr.final 각각 언제 열람 근거가 되는지). 새 조건을 만들지 않는다.
- 시험(model-versions-fragment.test.ts:189 근처)에 그 기본값(결재선 없음 → appr.final, appr.da는 결재선과 무관)이 설명에 있는지 단언을 더한다.
- 문장을 길게 늘리기보다 ‘열람 판정은 rules canUserSeeDoc과 같다’ + 조건 목록 형식도 좋다.

## 검사
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client` · `npm run api:check`. 통과 · 실패 · 건너뜀 수. 커밋(수정 2) 뒤 worker_done.
