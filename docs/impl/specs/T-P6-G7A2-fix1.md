# T-P6-G7A2 수정 1 — 리뷰 1 높음 5(같은 속성 id가 두 엔터티에 있을 때 화면 · 용어 자동분석 · 표준 표시 · 재검토 · 옛 요청이 엔터티를 섞음)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약 담당(packages/*) + BE(apps/api) + FE(apps/web). 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-104, 브랜치 Jake0415/t-p6-g7a2(지금 HEAD 5ed024a1에서 이어서 — 새로 checkout -B 하지 않는다). DB는 처음 회차대로(-Name Jake0415/t-p6-702).
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7A2.md. 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7a2.txt · 앞 회차 보고: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g7a2.md.
- **이 작업만 packages/*를 바꾼다**(packages/model-doc은 건드리지 않는다). 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다. F-1054(ERD 인쇄 토큰) 쪽 동작 · 시험은 그대로 둔다.

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G7A2-01 높음** `apps/web/src/pages/standardize/StandardizePage.tsx:789` — 화면 상태(rowsById 등)가 itemId 키라 같은 속성 id의 두 엔터티 중 하나를 골라도 마지막 행의 entityId가 요청에 실림 → 고르지 않은 엔터티가 바뀔 수 있음. 고침: 선택 · 처리 입력 · 고정 행 · 미리보기 · 재검토를 (kind, entityId, itemId) 키로. 시험(web 단위): 두 엔터티 같은 itemId 중 한 행만 선택 → 요청에 그 entityId만.
2. **TP6G7A2-02 높음** `apps/web/src/pages/term-wizard/port.ts:22` — 용어 자동분석 미리보기 · 재검토 합치기가 kind:itemId 키. 고침: 조회 키에 entityId 포함. 시험: 두 행의 was · 재검토 결과가 서로 다른 사례.
3. **TP6G7A2-03 높음** `packages/rules/src/std-align.ts:85` — (entityId, itemId)로 속성을 찾은 뒤에도 표준 표시를 extra.attrs[itemId]로 읽음(모델 변환이 중복 id의 표준 표시를 생략) → was가 null, collab이 changed로 적용을 건너뜀. 고침: API 판정 · 비교에 엔터티별 표준 표시를 넘긴다. 시험(통합): 중복 id 두 속성에 서로 다른 표준 값이 저장된 경우 미리보기 was · 적용이 각자 맞음.
4. **TP6G7A2-04 높음** `apps/api/src/std-align/std-align.service.ts:445` — collab이 같은 id 두 속성 중 하나만 보류하면 API가 보낸 두 엔터티 모두를 재검토로 반환(applied와 review 모순), 감사 기록 복구 시 현재 작업본에서 엔터티를 다시 추정해 재응답이 달라짐. 고침: collab이 보류를 정할 때 entityId를 기록(collab 쪽 응답에 이미 entityId가 있으면 그것을 쓰고, 없으면 api 범위 안에서 요청 항목의 entityId로 짝지음 — apps/collab을 바꿔야 하면 멈추고 ask)하고, 처음 응답 · 재응답 모두 그 값. 시험: 하나만 보류 → review에 그 엔터티만, 같은 멱등 키 재응답 동일.
5. **TP6G7A2-05 높음** `std-align.service.ts:321` — entityId 없는 옛 요청이 적용 시점 작업본에서 대상을 다시 정함 → 미리보기 때 A에만 있던 속성이 지워지고 B에 같은 id · 같은 값이 생기면 B가 바뀜. 고침: 옛 요청은 미리보기 순번 작업본에서 소유 엔터티를 확인하고 적용 시점에도 같은 엔터티인지 검증(다르면 409 · 재검토). 시험(통합): 위 시나리오 → B 안 바뀜.
- 중간 06(옛 apiReview 재생 entityId 빈 값) · 07(nginx 인쇄 문서 응답 Referrer-Policy) · 08(page.goto 실패 로그에 fragment 토큰)은 고치지 않는다 → followups.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck`(web 단계가 main의 옛 dist 때문에 실패하면 처음처럼 임시 tsconfig로 확인하고 보고) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바뀐 packages · apps 시험>` · 통합 std-align · term-wizard(파일 하나씩, 5GB 이상) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 적는다.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
