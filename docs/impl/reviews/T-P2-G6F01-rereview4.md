치명 0 · 높음 1 · 중간 0 · 낮음 1

**T-P2-G6F01 재리뷰 4** · `5931dbc...9355363` · `outcome: failed`

- **TPG6F01-R3-01 안 고쳐짐.** 다섯 저장 경로의 `getSpread` 호출은 제거됐지만, 끌기 도중 보기가 바뀌면 원래 보기에 새 보기의 배율로 계산한 좌표를 저장합니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/src/pages/model/ModelPage.tsx:725)
- **TPG6F01-R3-02 고쳐짐.** 커밋 시 선택 ID·배치·범위가 달라지면 취소하고, 재예약과 언마운트 때도 기존 타이머를 정리합니다. 콜백은 `shownNow`를 다시 확인합니다. 세 값이 같으면 다시 렌더링해도 예약이 유지됩니다. [Canvas.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/src/pages/model/canvas/Canvas.tsx:257)

**[TPG6F01-R4-01] 높음 · 이번 수정의 회귀**

통합 배치에서 엔터티나 메모를 끌다가 `Alt+2`로 물리 배치에 전환한 뒤 놓으면, 끌기 시작 때의 배치와 저장 대상은 그대로인데 `L().spread`는 예약 보기 `phys`의 값으로 바뀝니다. 원래 배율이 1.5이고 `phys` 배율이 1이면, 화면 x=720에서 끈 엔터티의 논리 x가 480에서 720으로 잘못 저장됩니다. 수정 전에는 끌기 시작 때 잡아 둔 범위의 배율을 읽었습니다. 배치나 보기가 바뀌면 진행 중인 끌기를 취소하도록 제안합니다. 근거는 수정 4 지시서 10행과 목업의 범위별 배율·좌표 변환입니다. [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/src/pages/model/ModelPage.tsx:718) · [model.html](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/docs/ux/mockups/model.html:299)

**[TPG6F01-R4-02] 낮음 · 참고**

논리 배치로 되돌리는 시험에서 새 보정 예약을 포함해 두 건을 세는 것은 타당합니다. 다만 `n.ran === 1`만으로는 어느 예약이 실행됐는지 판별할 수 없습니다. 선택 해제 시험은 커밋 기준으로 빈 캔버스를 클릭하고 선택 해제·pan 유지·콜백 0회를 단언합니다. `ResizeObserver` 대체는 테스트 파일 안에 있습니다. [model-canvas-g6f01.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/apps/web/test/model-canvas-g6f01.test.ts:1074)

E2E는 자식일 → 부모 → 자식이 순서로만 바뀌었습니다. 좌표와 `BH-model-210`의 재귀 관계 ID·`path.hit`·클릭 후 거부 단언은 유지됩니다. `git diff --check`는 종료 코드 0이었으며, 시험과 브라우저는 실행하지 않았습니다. [model-g6f01.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f01/e2e/behaviors/model-g6f01.spec.ts:177)