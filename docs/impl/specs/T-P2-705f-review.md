역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-705f.md, docs/ux/02-flows.md 431줄 부근 · 442 ~ 451줄, 목업 docs/ux/mockups/model.html(flowBand here='model' · 485 · 1490 · 1491줄) · import-excel.html(602 · 656줄) + assets/app.js, 동작 목록 BH-model-472 · 474 · 492 · BH-import-excel-073
작업: T-P2-705f 리뷰 — 범위 `ead7c22...7d9f520`(worktree t-p2-705f, 브랜치 Jake0415/t-p2-705f). FE L2: 모델 화면 ‘처음 표준화’ 진행 띠(새 ModelFlowBand · flowBand.ts) · check=1로 검증 패널 열기 · 가져오기 완료 FK 후보 안내(fkCandLeft).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 띠 표시 조건 · 단계 숫자(① 문서 · ②③ std-align 머리 · ④ 검증 계산)가 목업 · 표준 맞추기 띠와 같은지, building · failed 처리와 3초 다시 읽기가 새지 않는지(해제 · 영역 바뀜).
- 권한: model.edit 없음 = ‘모델러가 처리할 단계’ · [확정 신청]은 model.submit만 · 결재 중 · 확정본 흐리게 + 이유(BH-492 · 523). 숨김 · 흐리게가 PERMS와 맞는지.
- check=1: 이동마다 한 번 열기 · 같은 화면 링크는 이동 없이 패널 — 반복 열림 · 닫은 뒤 다시 열림 같은 회귀.
- FK 후보 수 정의(목업 602 cand와 같은지 — 만들 관계로 덮인 컬럼 제외).
- ModelPage.tsx 변경이 기존 동작(407g presence 등)을 건드리지 않는지.
- 조정자 결정(지적하지 않음): 모델 검증 일괄 처리(BH-481 · 482 · 485) D-068 P3. band.ts와 flowBand.ts 중복은 followup F-668.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP705f-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
