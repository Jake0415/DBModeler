# D-188 '연결 기준 변경' 정확 판정(F-696) — 참조 서명 구조를 먼저 정하고 3작업으로 나눈다

- 날짜: 2026-12-18 · 조정자 결정(위임 모드) · 사후 검토 대기
- 배경: D-112로 P6에 미룬 F-696. 사용자 지시(2026-12-18, '작업이 오래 걸리는 이유' — A안: 설계 · 구조를 지시서에서 먼저 정함, B안: 큰 작업을 나눔)에 따라 구현 전에 구조를 정한다. 근거 조사: MD-50 · 51 · 53(docs/spec/da-feature-spec/30-metadata-design.md:164 ~ 167), T-P3-012가 만든 TermSig · termSigText · compareTermSig(packages/model-doc/src/term-sig.ts) · 속성/엔터티 sig 칸(schema.ts:92 · 103)은 있으나 기록 · 비교하는 곳이 없음(P3-followups-triage.md:4).

## 결정
1. **서명 형식**: 기존 `TermSig` · `termSigText` 그대로. 판 값 = 용어 ver · 단어마다 ver(wordIds 순서) · 도메인 ver · 분류 ver. **그룹은 id만 넣고 rev는 넣지 않는다** — domain_groups.rev는 이름 · 설명 수정에도 오르는 낙관적 잠금 값이라 틀린 '연결 기준 변경'을 만든다(MD-50의 '그룹 ID+버전' 중 버전은 그룹 소속 변경 = id 변경으로 대신). 되돌리기: term-sig-hash의 그룹 판 칸 한 줄.
2. **해시**: `@neodb/rules`에 `termSigHash(src) = termSigOf(src, sha256Hex(termSigText(src)))` 한 곳(브라우저 · Node 같은 값). model-doc은 @neodb/* 의존 없음 유지.
3. **근거 읽기**: `@neodb/db`에 `readTermSigSources(db, termIds)` — 용어 · 단어 · 도메인 · 분류 · 그룹을 한 번에 읽음.
4. **기록 시점 · 위치**: term을 쓰는 모든 곳에서 sig도 함께(연결 해제 = sig null). FE(사전 끌어 놓기 · 자동완성 확정)는 **API가 계산해 준 `DictSearchItem.sig`(선택 칸)** 를 그대로 쓴다. collab 일괄(bulk.ts apply_term · relink · T-DONE)은 collab이 readTermSigSources + termSigHash로 계산.
5. **비교**: worker judge rows.ts — 저장 sig가 있으면 `compareTermSig(saved, now)`가 changed · relinked면 `link_basis_changed`(OK 행만이 아니라 연결된 모든 행 — T-DONE 포함). 저장 sig가 없으면(옛 연결) 지금 추정 그대로(D-112). 판정 지문 `attrJudgeSig`에 저장 sig.h 포함(다시 연결하면 재판정).
6. **분류 · 그룹 변경 재판정 계기**(JUDGE_ITEM_REF_KINDS에 없음): 이번 범위 밖 → followups(분류 ver가 서명에 들어가므로 다음 판정 때는 반영됨).
7. **작업 나눔**: T-P6-302b 계약(packages — 하나씩) → T-P6-302c BE(api 검색 sig · collab 일괄 기록 · worker 비교) ‖ T-P6-302d FE(sig 기록).

## 보정(2026-12-18 · T-P6-302c 지시서 작성 때 — 조정자)
- 4항 보정: 표준화 일괄(apply_term · relink)의 sig는 **API가 std-align apply 트랜잭션 안에서 계산**(readTermSigSources + termSigHash)해 일괄 요청 항목(BulkAlignItem.sig — packages/model-doc batch-protocol.ts 계약에 선택 칸 + bulkOk isTermSig 검사, 302c 작업자 질문에 조정자 B안)에 싣고, collab bulk.ts는 받은 값을 setAttrStd/setEntityStd로 쓰기만 한다(collab에 DB 읽기를 더하지 않음 — 계획 · 적용이 같은 트랜잭션). 되돌리기: collab에서 계산하려면 bulk.ts가 readTermSigSources를 부르게.
- 가져오기 경로(import-build attrInput · fitColumns — packages, ddl-upload stdPickOf)의 sig 기록은 범위 밖 → F-1870(sig 없으면 D-112 추정으로 떨어져 해 없음). FE '용어 없음' 변경 때 기존 term이 남는 문제 → F-1871.
