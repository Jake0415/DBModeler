치명 0 · 높음 1 · 중간 0 · 낮음 0

T-P2-505b 재리뷰 1 · `9245438...f1e4af5` · outcome `failed`

- **TP2505b-01 고침** — 같은 키로 재시도해 늦은 커밋을 찾은 경로도 응답 전에 판정 머리를 `stale`로 표시한다.
- **TP2505b-02 고침** — 엔터티 `T-WAIT` 제안은 이름을 유지하고, 약어가 없으면 물리명만 비운다. 미리보기에서 현재 물리명이 유지된다. 이 과정에서 적용 요청의 멱등성 회귀를 발견했다.
- **TP2505b-03 고침** — 버전 `FOR SHARE` → 머리 `FOR UPDATE` 순서로 잠가 502와 순서를 맞췄다.
- **TP2505b-04 고침** — 통합 시험이 DB에 저장한 순번을 기준으로 뒤처진 머리의 `stale` 전환과 해당 순번을 반영한 머리의 `fresh` 유지를 검증한다.

**[TP2505b-R1-01] 높음 · [std-align-input.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505b/apps/api/src/std-align/std-align-input.ts:113)**  
문제 — 공용 멱등 기록이 없고 기존 커밋을 조회하는 경로에서, 파서가 `phys: ""`를 지문 계산 전에 제거한다. 이 때문에 빈 값과 필드 생략만 다른 두 본문이 같은 지문이 되어, 같은 키로 보낸 다른 본문에도 기존 커밋을 200으로 반환할 수 있다. 반대로 수정 전 빈 값을 포함해 커밋된 요청은 수정 후 동일한 본문으로 재시도해도 지문이 달라 409가 된다.  
근거 — `stdAlignApply` 계약은 같은 키·같은 본문의 재시도에는 같은 결과를, 같은 키·다른 본문에는 409를 요구한다. 커밋 복구 경로는 파싱된 `picks`로 지문을 계산한다. [적용 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505b/apps/api/src/std-align/std-align-contract.ts:1798) · [지문 비교](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505b/apps/api/src/std-align/std-align.service.ts:210)  
제안 — 지문 계산에는 명시된 빈 값을 보존하고, 변경값을 계산할 때만 빈 물리명을 생략으로 처리한다. 늦은 커밋 재시도 시험에 동일 본문 200과 빈 값·생략이 다른 본문 409를 추가한다.

`git diff --check`는 종료 코드 0이었다. 테스트는 실행하지 않았다. 지정된 수정 지시서와 리뷰 결과 원문을 찾지 못해 이전 지적은 인접 워크트리의 리뷰 지시서와 diff에 표시된 ID를 대조해 판정했다.