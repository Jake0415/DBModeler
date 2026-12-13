# T-P4-002b 수정 1 — 리뷰 1 높음 4

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-101, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 BE+FE. 모델 claude-opus-5-5 · medium. 지시서 docs/impl/specs/T-P4-002b.md 그대로. 리뷰 docs/impl/reviews/T-P4-002b-review.md. 결정 D-130 ⑦ · D-131 ①.

## 고칠 것
- **TP4002b-01(높음)**: apps/api/src/dict-batch/dict-batch.service.ts:384 — 재검사에서 약어가 겹친 두 행을 오류로 저장한 뒤 한 행의 약어를 고치면, 다른 행은 개별 재판정에서 신규로 돌아오지만 저장 상태는 오류로 남아 계획 조회가 ‘판정 변경’으로 잡고 신청이 막힌다. **묶음 안 중복 오류를 함께 다시 판정 · 갱신**하고(BH-excel-import-123), 충돌 한쪽을 고친 뒤 **바로 신청에 성공**하는 통합 시험(RED → GREEN).
- **TP4002b-02(높음)**: dict-batch.service.ts:249 — X-DUPID 복사 행에서 ‘ID 지우고 새 항목으로’ 뒤에도 이름 · 약어가 같으면 서버가 지운 ID를 다시 붙인다. 반대로 X-DUPID가 아닌 일반 행의 ID도 지울 수 있다. **itemId null은 X-DUPID(087) · 목업 행 되돌리기 상태에서만** 받고(그 밖은 400), **새 항목으로 바꾼 의도를 행에 남겨 다음 판정에도 유지**한다. 시험: 지운 뒤 재판정해도 ID 안 붙음 · 일반 행 null 거절.
- **TP4002b-03(높음)**: packages/rules/src/dict-batch.ts:72 — 처음 판정에서 ‘명’ 그룹 약어 NM_V91을 계산한 행을 분류 단어가 없는 그룹으로 바꾸면 옛 약어를 재사용해 NM_V93을 만든다. **자동 계산 약어는 바뀐 분류 단어 기준으로 다시 계산**하고 분류 단어가 없으면 짓지 않는다(F-1351 · D-131 ①). 사용자가 직접 넣은 약어와 자동 계산 약어를 구분한다. rules · worker · api 같은 결과 시험.
- **TP4002b-04(높음)**: BH-excel-import-087 · 088 · 123 · BH-import-excel-089는 verify: e2e — **E2E를 더한다**(e2e/behaviors의 엑셀 가져오기 시험 파일): 두 ID 버튼과 토스트, 재검사 뒤 5단계 오류 필터, 첫 단계 준비도 띠의 숫자. 시작 상태는 API로 준비(DB insert 금지).
- 같은 곳이라 함께 고쳐도 된다: **TP4002b-05(중간)** dict-batch.openapi.json:1136 operation 설명에 @desc+ · 코드값 묶음 400 조건 명시 → `npm run api:generate`(손으로 고치지 않음).

## E2E 실행(이번에 꼭)
- 여유 메모리 5GB 이상일 때 `npx playwright test <엑셀 가져오기 E2E 파일> --workers=1`. worktree api가 main의 @neodb/rules · domain dist를 읽는 문제는 지난 보고의 **NODE_OPTIONS=--import=<scratchpad 로더>**(resolve 후크 — 링크는 바꾸지 않음)로 돌린다. 메모리가 끝내 5GB 아래면 30분 안에서 기다렸다 시도하고, 그래도 안 되면 그대로 보고(조정자가 병합 뒤 main에서 돌린다).
- `npm run test:integration` 전체도 같은 조건으로(메모리 부족으로 지난번 중단).

## G1
- `npm run typecheck`(main dist 불일치 1건은 보고) · `npm run lint` · 바뀐 패키지 · 앱의 vitest(`VITEST_MAX_FORKS=2`) · `npm run test:integration` · 위 E2E — 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN.
- 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 1`.
