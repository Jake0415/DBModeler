역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F09.md, 결정 D-070(3 — 모르는 · 범위 밖 영역은 첫 영역), 목업 docs/ux/mockups/model.html · assets/app.js(필요한 줄만 — 목업 = 사양)
작업: T-P2-G6F09 리뷰 — worktree t-p2-g6f09. 커밋 da0add03 · 65ceb7ac · 8ad8b650 · c10320ed(`git diff 49cfacc9..c10320ed`, 22 파일).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **권한 · 존재 숨김**: AreaPicker guide/MovedNote — 모르는 · 범위 밖 영역 주소에서 첫 영역으로 갈 때 범위 밖 영역의 이름 · 존재를 드러내지 않는지(D-070 3 · F-469). 편집 가능한 영역이 하나도 없을 때. demo/DEMO_RO 읽기 전용이 쓰기를 막는지.
- **트리 명령(treeCmd · treeCmdBus · ModelObjTree)**: 흐림 항목(aria-disabled)이 키보드 · 명령 버스로도 실행되지 않는지, 권한 없는 계정 · 읽기 전용 상태에서 쓰기 명령이 나가지 않는지.
- **복구 비교(recover/compare.ts)** ALL_VIEW 예외 · 휴지통 groups · ImportUndo: 기존 동작 회귀.
- **ModelPage.tsx**: BannerBox 교체(shownBanners 삭제)로 사라진 띠가 없는지, G6F08과 같은 파일 — 충돌은 조정자가 병합에서 처리(지적하지 않음).
- **시험**: 새 단언이 결과를 직접 보는지.
- 조정자가 아는 것(지적하지 않음): 작업자 보고의 남은 실패 행(387 · 404 · 406 · 413 · 108b · 122 · 512 시험 차이, 389 · 390 · 064 s 없음, 408 · 043 · 516 계약 공백, 427 · 449 · 450 · 068 · 511 · 522 · 468), 임시 이유 문구 HIDE_LATER · MKFK_LATER · KEEP_LATER, S-07 시나리오 충돌 · R-17(조정자 결정).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 50줄 이내(접두 TPG6F09-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
