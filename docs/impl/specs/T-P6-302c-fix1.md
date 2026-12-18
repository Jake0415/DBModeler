# T-P6-302c 수정 1 — 리뷰 1 높음 2(연결 용어 구성 단어 영향 항목 · 같은 용어 다시 적용 때 sig 갱신)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit).** **RED 확인은 시험으로 — 시험을 먼저 쓰고 실패를 본 뒤 src를 고친다(src를 잠시 끄거나 되돌리지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃의 node_modules 링크 · packages dist를 바꾸지 않는다. 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.**
> **통합은 파일 하나씩 여유 메모리 5GB 이상**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 미만이면 기다렸다 다시 확인, 시작 직전 값을 보고).

역할: BE(T-P6-302c 범위 그대로 — apps/api · apps/worker · apps/collab + 각 test). **packages/* 는 바꾸지 않는다**(필요해 보이면 고치기 전에 `orca orchestration ask`). 회차 **수정 1** · 모델 claude-opus-5-5 · medium.
- worktree t-p3-102, 브랜치 **Jake0415/t-p6-302c 그대로**(1a550f47 위). 리뷰 전문 docs/impl/reviews/T-P6-302c-review.md, 지시서 T-P6-302c.md, 결정 D-188(보정 포함).

## 구조(이대로 구현 — 바꿔야 하면 고치기 전에 `orca orchestration ask`)
### 1. [TP6302c-01] 높음 — 연결 용어의 구성 단어 · 도메인을 영향 항목에(apps/worker만)
- 지금: 영향 항목은 build.ts:121 computeJudge `refs: [...refs, ...attrCodeRefs(model, refs)]` — 앞 refs는 rules judgeRefs(이름 분해 단어만). 저장 writeJudge → model.judge_refs, 읽기 scan.ts:73 · build.ts:89(items 모드). dict.words 트리거는 `word`/`id:<wordId>`를 남긴다.
- 새 함수 `linkSigRefs(rows, model, sigNow, have)`(judge/sig-refs.ts 또는 code-lookup.ts 곁, attrCodeRefs와 같은 방식):
  - 대상은 **projectRows가 낸 행만**(속성 c.rows.attrs의 itemId · entId, 엔터티 c.rows.entities) — 행 없는 항목에 걸면 items 모드에서 묘비가 생긴다.
  - 항목마다: 연결 용어 = extra.attrs[id].term(엔터티 extra.entities[id].term). 단어 = `sigNow.get(term)?.words` ∪ 저장 `sig.words` → `{refKind:'word', refKey: judgeIdKey(w)}`. 도메인 = sigNow.dom ∪ 저장 sig.dom → `{refKind:'domain', refKey: judgeIdKey(d)}`.
  - (itemId, refKind, refKey)로 `have`까지 포함해 중복 제거(judge_refs PK).
- computeJudge: `const base = [...refs, ...attrCodeRefs(...)]; refs: [...base, ...linkSigRefs(projected, model, r.sigNow, base)]`.
- 분류 · 그룹 트리거(packages/db)는 범위 밖(F-1860).

### 2. [TP6302c-02] 높음 — 같은 용어를 다시 적용해도 sig 계산 · 기록(apps/api + apps/collab)
- **api**(std-align.service.ts:329 ~ 332, std-align-calc.ts:279 ~ 293): sig 대상 = `!c.skip`이고 action이 apply_term · relink인 항목. 용어 id = fields.term이 있으면 after(문자열일 때만, null이면 sig 없음), 없으면 `alignItemNow(model, c.kind, c.itemId)?.term`. 모아 readTermSigSources 한 번 + termSigHash. bulkPayload/BulkRequestInput에 `termOf?: (c) => string | null` — `sig = sigs.get(set.term이 문자열이면 set.term, 'term' in set이면 없음, 아니면 termOf(c))`. 기존 단위 시험 계약 유지.
- **collab**(bulk.ts writeAttr :68 · writeEntity :90): build에서 todo에 `nowTerm: now!.term ?? null`. set.term이 없을 때 `else if ((action==='apply_term'||action==='relink') && it.sig !== undefined) { const g = sigFor(it, nowTerm); if (g) marks.sig = g; }` — 형식 틀림 · 다른 용어 sig면 쓰지도 지우지도 않는다(keep 원칙). bulkOk(packages)는 그대로.
- 바뀌는 칸 없이 sig만 낡은 항목(modelChangesOf가 뺌)은 범위 밖(F-1879).

## 시험 — 지적마다 RED(1a550f47에서 실패) → GREEN
1. worker 통합 `apps/worker/test/integration/judge-sig-302c.test.ts`에 사례 추가: 단어 W-S1 · W-S2 · W-X(이름 분해에 안 나오는 단어), 용어 T-X(이름 '서명순번', word_ids {W-S1, W-X}, 도메인 D-S1), 속성 '서명순번'을 T-X에 연결 + 저장 sig(termSigHash) → scan. ① judge_refs에 (s1, 'word', 'id:W-X') 행 있음 ② `W-X` ver+1 → scan → attr_idx 사유 link_basis_changed. 도메인 판만 올린 경우도 하나.
2. collab 단위 `apps/collab/test/bulk-sig-302c.test.ts`: 옛 sig(다른 해시)가 있는 속성에 apply_term(set에 term 없음) + 같은 용어 새 sig → attrSig = 새 sig. 짝: 다른 용어 sig면 옛 sig 그대로. 엔터티도 같은 짝.
3. api 통합 `apps/api/test/integration/std-align.test.ts`(999행 T-DONE 준비 재사용): 이미 T-DLV로 연결된 속성에 apply_term T-DLV → 마지막 collab 호출 payload items[0]에 set.term 없음 + `sig = termSigHash(...)`.

## 고치지 않는 것(followups)
TP6302c-03(F-1877) · 04(F-1878) · 엔터티 용어 sig(F-1875) · 분류 · 그룹 트리거(F-1860).

## 제출(G1 — 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/worker apps/collab apps/api/test/unit`(바꾼 범위) · 통합 파일별(judge-sig-302c · std-align · collab batch.bulk — 5GB 이상) · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`(지적별 · RED 증거 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 높음 2.
