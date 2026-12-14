# T-P4-G4F3 수정 1 — 리뷰 1 높음 1(생성 클라이언트)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-109, 이 브랜치 그대로(6592881b 위). 모델 claude-opus-5-5 · medium. 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P4-G4F3.md 그대로.

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  [TP4G4F3-01] 높음 · packages/api-client/src/generated/types.gen.ts:97
  OpenAPI의 ApiError.code에는 AUTH_SSO_ONLY와 SESSION_PASSWORD_EXPIRED가 들어갔지만, 생성된 클라이언트 타입에는 두 값
  이 빠져 있습니다. 문서 생성 일치 시험은 통과해도 api:verify는 클라이언트 재생성 차이로 실패합니다. docs/arch/05-api-
  contract.md §4-2에 따라 npm run api:generate 결과를 함께 커밋하세요.
  [TP4G4F3-02] 중간 · apps/web/src/pages/outputs/OutputsPage.tsx:467
  조회 범위를 회수한 뒤 만들기가 403으로 거절되면, 오류 화면은 /auth/me를 다시 요청하면서 캐시된 계정 정보로 셸을 먼저
  그립니다. 응답이 늦으면 이전 권한의 메뉴가 그동안 표시됩니다(apps/web/src/pages/ErrorPage.tsx:250). 403 본문은 즉시
  표시하고, 권한에 따라 달라지는 셸은 재확인 뒤에 표시하세요. apps/web/test/outputs-page.test.ts:430에 계정 응답을 지
  연시켜 메뉴 갱신까지 확인하는 단언을 추가하면 이 경로를 검증할 수 있습니다.
  outbox는 보류 행을 배치 제한 전에 제외하므로 다른 topic의 전달 순서와 재시도 규칙이 유지됩니다. 처리기를 등록하면 보
  류 목록에 남아 있어도 전달되며, 통합 시험이 이 동작을 단언합니다. 다운로드 경로는 파일 403 뒤 산출물 목록을 다시 조
  회하며, 이번 만들기 경로에서 발생한 계정 캐시 초기화 경쟁은 같은 방식으로 발생하지 않습니다. 기존 단언이 약화된 부분
  은 없었습니다.
  직접 실행한 worker·웹 단위 시험 37개와 OpenAPI 생성 일치 시험 1개가 통과했습니다. DB 통합 시험과 전체 api:verify는
  실행하지 않았습니다.
```

## 고칠 것
- **01(높음)**: `npm run api:generate`를 돌려 packages/api-client/src/generated(types.gen.ts 등)의 실제 차이(AUTH_SSO_ONLY · SESSION_PASSWORD_EXPIRED)를 커밋한다. 줄 끝만 다른 파일은 되돌린다. 손으로 고치지 않는다. 이 작업에 한해 packages/api-client/src/generated 쓰기를 허락한다(생성물만). `npm run api:verify`가 통과해야 한다.
- 02(중간)는 고치지 않는다(followups F-1404).

## G1
`npm run build` · `npm run api:verify` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client apps/api/test/openapi.test.ts`. 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 1`.
