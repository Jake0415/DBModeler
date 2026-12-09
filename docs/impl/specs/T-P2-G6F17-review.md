역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F17.md(## 할 일 1 ~ 6 · ## 권한), 결정 D:/project/DBModeler/docs/impl/decisions/D-075-p2-g6f01-adopt-after-fix5.md(R5-01 — 6번 항목), D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md, 목업 docs/ux/mockups/model.html 577 · 589 · 1902 · 1903 · docs/ux/mockups/assets/app.js 1641 부근(decompose · abbr — 목업 = 사양)
작업: T-P2-G6F17 리뷰 — worktree t-p2-g6f17. **기능 커밋 `58fb7399`**(`git show 58fb7399` — apps/web/src/pages/model/dict/physPreview.tsx(새 파일) · canvas/EntityNode.tsx · canvas/NameAssist.tsx · ModelPage.tsx + 시험 model-name-preview.test.ts(새 10건) · model-canvas-g6f01.test.ts(F-714 3건))를 본다. **픽스처 커밋 `942c699f`**(apps/web/test 24파일 — main의 G6F12b 병합으로 필수가 된 `ModelVersion.work` 칸을 픽스처에 채움)는 **기대값 · 단언이 바뀌지 않았는지만** 본다. main 받기 커밋 `4a9af68d`는 보지 않는다(충돌 없음).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **미리보기 = 목업**(할 일 1 · 2 · 5): 통합 보기(배치 A)에서만 엔터티 이름 · 속성 이름 입력 칸 바로 뒤 `.pv`(`aria-live="polite"`), 입력마다 trim 값 → ‘물리 → ’ + 분해 약어, 비면 ‘물리명은 이름에서 만듭니다’. 미확인 조각은 목업 app.js 1641처럼 **묶음마다 `?`**, 구분자는 검수 기준(naming.sep). 논리 · 물리 보기와 읽기 전용(편집 못 하는 버전 · 권한)에서는 보이지 않는지.
- **분해를 새로 만들지 않았는지**(할 일 3): `packages/rules`의 `decomposeName`(dict-check.ts 216)에 사전 검사 문맥을 넣어 쓰는지, physPreview.tsx에 자체 분해 · 약어 규칙이 생겼는지.
- **문맥을 못 읽을 때**(할 일 4): 403 · 500 · 네트워크 실패 · 읽는 중이면 약어를 지어내지 않고 ‘물리명은 이름에서 만듭니다’만(글자를 그대로 옮기지도 않음). 403을 null로 기억해 다시 부르지 않는 것이 **계정이 바뀐 뒤에도** 남는 길(조회 키 `['model','name-ctx', 계정 epoch]` — D-056: 계정 정체가 바뀌면 앞 계정의 문맥 · 403 기억이 새 계정에 쓰이지 않아야 한다).
- **6번 — 끌기 규칙(F-714 · D-075 R5-01, 높음이었던 것)**: ModelPage.tsx의 `dragScope` · `scopeTurn$` — 끄는 도중 범위(영역 + 보기 + 배치)가 **한 번이라도** 바뀌면 그 끌기는 놓을 때 쓰기 0회 · 자리는 끌기 전 그대로 · 다음 끌기는 정상 저장. 엔터티 · 메모 둘 다. 범위가 바뀌지 않은 보통 끌기 · 여러 개 함께 끌기가 저장되지 않는 회귀(있으면 치명 — 이동이 사라짐). 재는 구조 · 저장 좌표 계산(G6F01)을 건드리지 않았는지.
- **성능 · 질의**: 미리보기가 입력마다 서버를 부르는지(문맥은 한 번 읽고 기억), 노드가 많은 캔버스에서 노드마다 조회를 따로 거는지.
- **시험**: model-name-preview 10건이 목업 문구 · `?` · 구분자 · 403/실패 문구를 결과로 단언하는지, F-714 3건이 RED였던 길(‘바꿨다 원래 배치로 돌아와 더 끌고 놓음’ · ‘이동 없이 돌아와 놓음’ · 메모 물리 → 통합 복귀)을 실제 쓰기 횟수로 단언하는지.
- **픽스처 커밋 942c699f**: 공용 도우미 `area()`(catalogServer) · `ver()`(modelVersionsServer)에 넣은 기본값(work null · ownerName null · reviewStep null · submittedAt null · tables 0)과 직접 쓴 리터럴의 `work: null` 밖에 바뀐 것이 없는지 — 기대값 · 단언 · skip 변경이 있으면 막는 실패.
- 조정자가 아는 것(지적하지 않음): 실제 서버 403 계정 E2E 없음(model.edit 역할이 모두 dict.request를 가져 403 계정이 없음) · Orca 브라우저 목업 나란히 비교 안 함 · 사전 화면 문맥 캐시(dictionary/request/ctx.ts)를 쓰지 않고 모델 화면 전용 캐시를 만듦 · `canUser('dict.request')`로 미리 막지 않음(늘 참인 분기).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 보고는 50줄 이내(접두 TPG6F17-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
