# T-P6-302c 리뷰

## 리뷰 1 — gpt-6.2-sol · medium · 1a550f47(범위 8d128899..1a550f47) · 2026-12-18

치명 0 · 높음 2 · 중간 2 · 낮음 0

T-P6-302c 1차 리뷰 · `Jake0415/t-p6-302c` · `8d128899` → `1a550f47`

**[TP6302c-01] 높음 · [apps/worker/src/judge/build.ts:120](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/judge/build.ts:120) · 용어 구성 단어가 바뀌어도 증분 판정에서 연결 행을 놓칠 수 있습니다.**  
서명은 연결 용어의 `word_ids`로 계산하지만, 영향 항목 색인은 모델 행 이름을 분해한 단어만 등록합니다. 이름 분해 결과에 없는 구성 단어의 판만 오르면, `judge.scan`은 해당 행을 재판정하지 않고 머리 세대를 올릴 수 있습니다. D-188 §1·5에 따라 연결 용어의 실제 구성 단어 ID도 영향 항목에 등록하고, 그 단어의 판만 바꾼 뒤 `judge.scan` → `judge.build`에서 `link_basis_changed`가 저장되는지 검증해 주세요. [단어 참조 생성](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/rules/src/std-align.ts:418) · [증분 판정 결정](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/judge/plan.ts:50)

**[TP6302c-02] 높음 · [apps/api/src/std-align/std-align.service.ts:330](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/std-align/std-align.service.ts:330) · 같은 용어를 적용하면 서명이 갱신되지 않습니다.**  
`fields`에는 값이 달라진 칸만 들어갑니다. 이미 같은 용어 ID가 연결된 `T-DONE` 속성에 `apply_term`을 하면 신청 연결과 표준 표시는 바뀌지만 `fields.term`이 빠져 이전 서명이나 서명 없는 상태가 남습니다. D-188 §4 보정과 T-P6-302c 항목 2에 따라, 용어 적용 대상은 ID가 같아도 적용 트랜잭션에서 서명을 계산해 함께 저장해 주세요. 이전 서명이 있는 `T-DONE` 속성으로 이 경로를 검증해 주세요. [변경 필드 계산](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/rules/src/std-align.ts:203) · [collab 서명 기록](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/src/batch/kinds/bulk.ts:68)

**[TP6302c-03] 중간 · [apps/api/src/dict/dict.service.ts:196](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/dict/dict.service.ts:196) · 용어가 있는 검색 페이지의 DB 질의가 기존보다 한 번 늘어납니다.**  
용어 ID를 한 번에 읽으므로 결과 건수에 따른 N+1은 없습니다. 현재 시험은 새 구현에서 용어 1건과 3건의 질의 수를 비교해 고정 비용 증가를 잡지 못합니다. 기존 총 질의 수가 기준이라면 서명 근거를 기존 용어 조회에 합치고, 같은 검색 조건에서 총 질의 수를 고정해 주세요. [검색 질의 수 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/p6-302c-dict-sig.test.ts:65)

**[TP6302c-04] 중간 · [apps/api/src/dict/dict.service.ts:218](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/dict/dict.service.ts:218) · G1의 줄 커버리지와 RED 증거가 부족합니다.**  
작업자 보고 기준 `dict.service.ts`는 31.7%로 파일별 80% 기준에 미달합니다. 나머지 보고값 6개는 80% 이상입니다. 검색·collab·worker 통합 시험은 구현 후 작성되어 RED 기록이 없고, 단위·계약 RED는 작업자가 기록했다고 보고했습니다. 미달 파일의 검증을 보강하고, 빠진 통합 사례는 수정 전후 실행 결과를 남겨 주세요. [시험 계획 §2 G1·G2](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/impl/03-test-plan.md:42)

**검증 결과** · 단위·계약 5파일 28개 통과, `git diff --check` 통과. 통합 4파일은 Testcontainers가 컨테이너 런타임을 찾지 못해 77개 모두 미실행입니다. 커버리지 재측정은 임시 잠금 파일 생성이 `EPERM`으로 거부되어 새 줄의 실행 여부를 독립 확인하지 못했습니다. 코드에서 F-1865 `minLength`, 적용 트랜잭션 내 서명 조회, collab의 `isTermSig` 검사와 400 응답 경로, 문서당 한 번의 `readSigNow` 조회를 확인했습니다.

### 조정자 판정
- 높음 2(TP6302c-01 · 02) → 수정 1(opus-5-5 medium, t-p3-102). 중간 03 → F-1877, 04 → F-1878(dict.service 큰 파일 — 새 줄은 통합으로 덮임 보고, 통합 RED 없음은 자진 보고).

## 재리뷰 1 — gpt-6.2-sol · medium · 48c7ae19(범위 1a550f47..48c7ae19) · 2026-12-18

치명 0 · 높음 1 · 중간 1 · 낮음 0

T-P6-302c 재리뷰 1 · `1a550f47` → `48c7ae19` · 10개 파일

**[TP6302c-RR1-01] 높음 · [apps/collab/src/batch/kinds/bulk.ts:178](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/src/batch/kinds/bulk.ts:178)**  
같은 속성이 묶음에 두 번 들어오면, 두 번째 항목이 묶음 시작 시점의 용어와 서명을 비교합니다. 첫 항목이 `T-A`에서 `T-B`로 연결을 바꾸고, 두 번째 항목이 `set.term` 없이 `T-A` 서명을 전달하는 경우를 재현했습니다. 두 항목이 모두 적용되어 `term=T-B`에 `sig.term=T-A`가 저장됩니다. 수정 지시서 §2의 현재 연결 용어 일치 조건을 지키려면, 서명을 쓸 때 대상 맵의 `term`을 다시 읽고 일치할 때만 기록해야 합니다.

**[TP6302c-RR1-02] [참고] 중간 · [apps/worker/src/judge/build.ts:125](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/judge/build.ts:125)**  
기존 판정 색인을 유지한 채 배포하면, 전체 재구축 전까지 새 역참조가 빠진 행이 남을 수 있습니다. 이 상태에서 이름 분해에 없는 구성 단어의 판만 오르면 `judge.scan`이 영향 행을 찾지 못하고 머리 세대만 올릴 수 있습니다. 기존 색인을 유지하는 배포에서는 전체 재구축을 한 번 수행하는 방향이 적절합니다.

- **TP6302c-01 고침** · 투영 행에 한해 현재·저장 서명의 단어와 도메인을 합치고, 기존 참조를 포함해 `judge_refs` 기본 키 중복을 제거합니다. 구성 단어 판 변경 후 `scan → build`에서 `link_basis_changed`를 확인하는 통합 사례가 추가됐습니다.
- **TP6302c-02 안 고침** · API의 현재 용어 서명 계산과 `term: null` 처리는 맞습니다. Collab은 단일 항목에서 다른 용어 또는 잘못된 형식의 서명을 받으면 기존 서명을 보존합니다. 같은 항목이 묶음에 반복될 때는 RR1-01이 남습니다.

**검증** · `git diff --check` 통과, 단위 테스트 3개 파일 14건 통과, RR1-01 별도 재현. API·worker·collab DB 통합 테스트 77건은 Testcontainers가 컨테이너 런타임을 찾지 못해 미실행입니다.

### 조정자 판정
- 01 고침. RR1-01 높음(이번 수정이 만든 회귀 — 같은 속성 두 번 든 묶음) → 수정 2(opus-5-5 medium). RR1-02 [참고] → F-1886.

## 재리뷰 2(Sol medium, 2026-12-18) — c777454c

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6302c-RR1-01 고침.** `c777454c`에서 `set.term`이 없는 항목은 서명을 기록하기 직전에 대상 맵의 현재 `term`을 읽고, `sig.term`과 일치할 때만 서명을 기록합니다. 같은 속성이나 엔터티가 묶음에 두 번 들어와도 앞 항목이 바꾼 용어를 기준으로 비교합니다. [bulk.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/src/batch/kinds/bulk.ts:64)

**검증** `git diff --check`와 표적 단위 테스트 11개가 통과했습니다. 속성·엔터티 각각에서 이전 용어의 서명은 건너뛰고 현재 용어의 서명은 갱신하는 사례를 확인했습니다. DB 통합 시험은 미실행입니다. [bulk-sig-302c.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/test/bulk-sig-302c.test.ts:111)

### 판정(조정자)
- 통과. RR1-01 고침. 302d(535834df)와 함께 병합 → G4.
