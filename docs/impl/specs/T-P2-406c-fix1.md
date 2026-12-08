역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-406c.md, 리뷰 지시서 docs/impl/specs/T-P2-406c-review.md
작업: T-P2-406c 수정 1 — worktree t-p2-406c(브랜치 Jake0415/t-p2-406c, 마지막 83c520b)에서 이어서. 아래 리뷰(sol medium, 범위 16dad0f...83c520b)의 **치명 · 높음 전부**를 고친다.
모델 · effort: claude-opus-5-5 · medium
## 조정자 판정
- 막는 실패: 치명 · 높음 전부(아래 원문). 각 지적마다 실패하는 시험 먼저(RED) → 고침(GREEN).
- 고치지 않음: 중간 없음 → followups -(이번 회차에서 손대지 않는다 — 고친 곳과 겹쳐 자연히 고쳐지면 보고에만 적는다).
- 지적이 사양(목업 · 지시서 · 계약)과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다(조정자 판정).
- 범위 밖 파일(공용 패키지 등)이 필요하면 고치지 말고 orca orchestration ask로 묻는다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck(F-397 환경 오류는 이전처럼 구분해 적음) · npm run lint · 바뀐 경로의 VITEST_MAX_FORKS=2 npx vitest run <경로>
- trace:test · test:record 금지. 커밋 메시지에 ‘수정 1 · opus medium · 리뷰 지적 ID’.
보고: 지적 ID마다 고침/반론 · 바꾼 파일 · 명령별 통과/실패/건너뜀 · RED→GREEN 증거.

## 리뷰 원문
치명 1 · 높음 8 · 중간 0 · 낮음 0  
outcome `failed` · T-P2-406c, `16dad0f...83c520b`

**[TP2406c-01] 치명 · [keys.ts:152](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/keys.ts:152)**  
**문제** [속성만 삭제 (관계 유지)]가 FK 속성에 `del`을 붙이면서 부모 관계의 짝을 남깁니다. 식별 관계 삭제로 손자 FK를 지울 때도 같은 문제가 생깁니다. 현재 collab 보정 경로는 이런 짝을 발견하면 살아 있어야 할 관계 전체에 `del`을 붙입니다.  
**근거** BH-model-271·322, 설계 §13.1. `liveItems`는 지운 속성을 가리키는 짝을 걸러내므로 화면 스냅샷만 검사하는 테스트에서는 드러나지 않습니다. [relEdits.ts:186](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/relEdits.ts:186) · [doc-ctl.ts:316](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/collab/src/doc-ctl.ts:316)  
**제안** 속성에 `del`을 붙이는 트랜잭션 안에서 영향받는 살아 있는 관계의 `fk` 맵을 남은 짝으로 교체하고, 원본 Y.Doc의 참조 무결성을 검사하는 회귀 테스트를 추가합니다.

**[TP2406c-02] 높음 · [RelationPanel.tsx:108](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/panel/RelationPanel.tsx:108)**  
**문제** 식별 관계의 FK 짝을 바꾸면 직접 자식의 짝과 PK만 바뀝니다. 손자에 기존 키의 FK가 남고, 새 키의 FK 전파와 이름 충돌 해소가 빠져 있습니다.  
**근거** BH-model-310, 목업 `relMap` 3080~3104행. 현 패널 테스트는 짝을 해제하고 다시 맞추는 직접 자식 경로만 확인합니다.  
**제안** 손자 FK 정리와 전파를 해소 계획에 포함하고, 확정 시 새 짝과 함께 한 트랜잭션으로 적용합니다.

**[TP2406c-03] 높음 · [relOps.ts:240](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/relOps.ts:240)**  
**문제** 해소 창의 부모 키는 창을 열 때 캡처한 `spec.seeds`에서 오지만, 확정 시 `expect`는 현재 문서에서 다시 읽습니다. 창이 열린 사이 부모 키 타입이 바뀌면 사용자가 본 미리보기와 다른 타입으로 적용되고 `stale`도 감지되지 않습니다.  
**근거** T-P2-406c §2, `fkplan.ts`의 미리보기 기준 검증. 단위 테스트는 계획을 만든 **뒤** 문서를 바꾸므로 화면의 확정 경로를 검증하지 않습니다. [DupDialog.tsx:26](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/DupDialog.tsx:26) · [model-rel-units.test.ts:249](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/test/model-rel-units.test.ts:249)  
**제안** 사용자가 본 미리보기에서 기대값을 보존하고, 확정 시 불일치하면 문서 갱신 없이 행 오류와 다시 확인할 수 있는 상태를 표시합니다.

**[TP2406c-04] 높음 · [ModelPage.tsx:806](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/ModelPage.tsx:806)**  
**문제** 시스템 전체에서 편집 단축키는 차단하지만 도구 막대의 [되돌리기]와 [자동 배치]는 활성 상태입니다. 편집 기록이 있는 모델러가 시스템 전체로 전환한 뒤 [되돌리기]를 누르면 업무 영역 문서가 바뀝니다.  
**근거** BH-model-112, `03-erd-editor.md` §7. 기존 편집 버튼과 실행 가드가 시스템 전체 상태를 확인하지 않습니다. [builtin.tsx:74](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/ext/builtin.tsx:74)  
**제안** 시스템 전체 상태를 편집 도구 노출과 공통 실행 가드에 반영하고, 버튼을 통한 문서 변경도 차단되는지 확인합니다.

**[TP2406c-05] 높음 · [SystemView.tsx:30](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/system/SystemView.tsx:30)**  
**문제** 영역 카드는 `.grp`의 절대 위치를 그대로 쓰면서 좌표를 주지 않아 같은 위치에 겹칩니다. [맞춤]은 배율을 100%로 설정하며, 휠 이동·확대와 미니맵도 빠져 있습니다.  
**근거** BH-model-109·113, 목업 `sysFit`과 `miniSys`. 테스트는 카드 수와 100% 표시를 확인해 겹침과 맞춤 동작을 검증하지 못합니다. [model.css:122](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/styles/model.css:122) · [model-rel-page.test.ts:533](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/test/model-rel-page.test.ts:533)  
**제안** 카드가 겹치지 않게 배치하고, 전체 카드 경계를 기준으로 맞춤과 미니맵을 계산합니다.

**[TP2406c-06] 높음 · [register.tsx:59](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/register.tsx:59)**  
**문제** `?mode=P|A`와 마지막 보기 복원은 타입 매핑이 로딩 중이어도 즉시 모드를 바꿉니다. 이때 노드가 타입 미정으로 그려질 수 있고, 매핑이 도착해도 전역 `physOf` 교체가 메모된 노드를 다시 그리게 하지 않습니다.  
**근거** T-P2-406c §5, BH-model-012·177·178. 버튼 경로만 `pc.ready`를 검사합니다. [EntityNode.tsx:225](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/canvas/EntityNode.tsx:225)  
**제안** 초기 모드 복원을 타입 매핑 조회 완료까지 기다리게 하고, 매핑 변경이 노드 렌더링에 반영되게 합니다.

**[TP2406c-07] 높음 · [DupDialog.tsx:165](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/DupDialog.tsx:165)**  
**문제** 1건 팝오버가 열린 동안에도 바깥 편집 명령이 활성 상태입니다. 예를 들어 도구 막대에서 [되돌리기]를 누르면 팝오버가 열린 채 문서가 바뀝니다. 머리에도 ‘저장 대기 · 중복 속성 확인 중’이 표시되지 않습니다.  
**근거** BH-model-036·201, 목업 `dupFlow` 907~968행. 현재 테스트는 팝오버만 열고 즉시 Esc를 누르는 경로를 확인합니다.  
**제안** 해소 중에는 다른 로컬 쓰기를 차단하고 머리에 대기 상태를 표시합니다. 취소 후 문서 리비전과 저장 상태를 검증합니다.

**[TP2406c-08] 높음 · [RelTool.tsx:61](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/toolbar/RelTool.tsx:61)**  
**문제** 관계 종류 메뉴의 항목에는 `tabIndex={-1}`과 클릭 처리만 있어 키보드로 종류를 고를 수 없습니다. Alt+2도 도구 막대 버튼에 초점이 있을 때는 무시됩니다.  
**근거** BH-model-089·100·103과 목업 2200행. Alt+2의 초점 예외는 입력 칸과 시스템 전체 보기입니다. [ModelPage.tsx:703](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/ModelPage.tsx:703)  
**제안** 메뉴 열기·선택·Esc에 초점 이동을 연결하고, 도구 막대 초점에서도 모드 단축키를 처리합니다.

**[TP2406c-09] 높음 · [physView.ts:70](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/phys/physView.ts:70)**  
**문제** FK 짝이 있으면 부모 테이블명이나 부모 PK·자식 FK 컬럼의 물리명이 비어 있어도 FK와 인덱스를 표시합니다. 자식 컬럼의 물리명이 없으면 논리명이 물리 제약 열에 들어갑니다.  
**근거** BH-model-291·310, 목업 `fkOf`는 이 경우를 ‘FK 누락’으로 처리합니다. [assets/app.js:760](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/docs/ux/mockups/assets/app.js:760)  
**제안** 관계 패널과 제약 탭이 물리 FK 성립 판정을 공유하게 하고, 성립한 제약의 이름에 `namesFor` 결과를 사용합니다.

BH-model-270에 맞춰 기존 테스트에 확인 띠 단언과 [확인] 클릭을 추가한 변경은 적절합니다. `git diff --check`는 통과했습니다. 위 지적은 정적 검토 결과이며 테스트와 브라우저 검증은 실행하지 않았습니다.