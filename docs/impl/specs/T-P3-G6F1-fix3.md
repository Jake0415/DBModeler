역할: be(+ packages/rules dict-batch.ts 허락)
먼저 읽기: 리뷰 docs/impl/reviews/T-P3-G6F1-review.md(재리뷰 2), 수정 2 지시서 docs/impl/specs/T-P3-G6F1-fix2.md, docs/ux/07-dict-excel-roundtrip.md §E3
작업: T-P3-G6F1 수정 3
난이도: L3   모델 · effort: claude-opus-5-5 · **high**   회차: 수정 3
worktree: t-p3-108(브랜치 Jake0415/t-p3-108, 297788c5). env는 이미 있다.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 허락: packages/rules/src/dict-batch.ts + 시험(새 export 금지), apps/api/src/dict-batch/* · apps/worker/src/jobs/dict-batch* · 관련 시험.

## 조정자 원인 점검(수정 3)
재리뷰마다 칸 고치기 · 찾아 바꾸기의 **부분 재판정**(바뀐 행만 골라 갱신)에서 새 경계 경우가 나온다(05 사유 문구 잔류 · 06 건너뛴 편집을 전제로 한 그룹 오류 저장 · 07 중복 판정 순서). 원인은 증분 갱신 설계다. → **방식 변경**: 보정(칸 고치기 · 찾아 바꾸기 · 일괄 보정)이 코드 그룹의 행에 닿으면, 그 묶음의 **해당 코드 그룹 전체 행**을 **신청 준비와 같은 판정 함수(classifyDictRows 등)** 로 **파일 순서대로**, **실제로 적용된 편집만 반영한 값**(건너뛴 편집 제외)으로 다시 판정하고, 판정 · 사유(why) · 칸(bad)이 달라진 행을 모두 저장 · 응답한다. 행별 특례 분기(groupRows의 ‘이미 오류인 행 제외’ 등)는 없앤다.

## 할 일
1. 위 방식으로 dict-batch.service.ts(253 · 670 부근) 보정 경로를 바꾼다. 미리보기(고칠 행만 보여 주는 것)는 그대로 두되, 저장 · 응답은 그룹 전체 재판정 결과를 따른다.
2. 재리뷰 2의 세 경우를 각각 통합 시험으로(RED → GREEN): 05(B · C 위반, 파일 A · D, D를 B로 고침 → A의 오류 사유에 B가 남지 않음) · 06(찾아 바꾸기로 B의 코드값명을 금지 문자로 → B 편집 건너뜀 · A의 그룹 판정은 건너뛴 편집 없이 계산) · 07(A · A · C 그룹 오류, 두 번째 A 이름 수정 + C를 B로 → 보정 결과와 신청 준비가 같은 A를 남김).
3. **불변식 시험 하나**: 어떤 보정 뒤에도 ‘보정 응답으로 저장된 판정’ = ‘신청 준비의 전체 재판정’(판정이 바뀐 행 0건)임을 위 세 경우 + 기존 G6F1 경우에서 단언.
- 큰 그룹(3만 행) 재판정 시간은 측정만 하고 보고(막지 않음).

## 검사(G1)
typecheck · lint · VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch apps/worker/test/dict-batch · 통합 dict-batch.test.ts · E2E s23-dict-excel-code-chars · s23-dict-excel(임시 접합, 끝나면 지움). 명령마다 통과 · 실패 · 건너뜀 수. trace:test · test:record 금지.

보고 → worker_done: 항목별 결과, 바꾼 파일, RED → GREEN, 수, 큰 그룹 시간, 커밋 해시.
