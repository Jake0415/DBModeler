치명 0 · 높음 10 · 중간 0 · 낮음 0

outcome `failed` · `815df0d...cdd3ee9` 정적 리뷰. 시험 실행 결과는 검증 범위에서 제외했습니다.

[TPG6B10-01] 높음 · [approvals-g6b10.spec.ts:147](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:147) 및 186행  
문제 — `BH-approvals-003`, `007`의 참조함 건수와 전체 목록 기대값을 같은 결재 API에서 가져옵니다. API와 화면이 함께 열람 불가 문서를 포함해도 두 시험이 통과합니다.  
근거 — `approvals.html` 186~190행과 `assets/app.js` 1677~1681행은 열람 가능한 문서만 집계하고 표시하도록 정합니다.  
제안 — 같은 사용자에게 보이는 문서와 숨겨지는 진행 중 문서를 준비해 건수와 문서 ID를 직접 단언합니다.

[TPG6B10-02] 높음 · [approvals-g6b10.spec.ts:309](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:309)  
문제 — `BH-approvals-017`의 사전 신청 분기는 화면에 남은 행만 순회합니다. 필터가 해당 문서까지 전부 숨겨도 반복문이 실행되지 않아 통과합니다.  
근거 — `approvals.html` 253~257행은 선택 유형과 일치하는 문서를 남깁니다.  
제안 — 사전 신청 필터 적용 후 준비한 사전 문서 ID가 남는지 단언합니다.

[TPG6B10-03] 높음 · [approvals-g6b10.spec.ts:739](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:739)  
문제 — `BH-approvals-032`에서 신청자와 DA 승인자 모두 `appr.final`이 없습니다. 신청자·1단계 승인자 배제 규칙을 삭제해도 시험이 통과합니다. 대리 승인 시 원 담당자 배제도 검증하지 않습니다.  
근거 — `assets/app.js` 148~160행과 `15-rbac.md` 47행은 최종 승인 권한이 있어도 해당자를 별도로 배제합니다.  
제안 — 최종 승인 권한을 가진 신청자·1단계 승인자와 독립 승인자를 준비해 같은 문서에서 차례와 동작 거부를 비교합니다.

[TPG6B10-04] 높음 · [approvals-g6b10.spec.ts:511](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:511)  
문제 — `BH-approvals-038`에서 `J`와 `K`를 연달아 누른 뒤 최종 선택만 검사합니다. 두 키가 모두 작동해도 원래 행으로 돌아옵니다. Alt 조합도 시험하지 않습니다.  
근거 — `approvals.html` 985~992행은 Ctrl·Alt 조합과 단일 키 설정이 꺼진 경우 각 단축키를 차단합니다.  
제안 — 양옆에 행이 있는 문서를 선택하고 키를 한 번씩 누를 때마다 선택과 모달 상태를 확인합니다.

[TPG6B10-05] 높음 · [approvals-g6b10.spec.ts:634](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:634)  
문제 — `BH-approvals-046`은 화면에 실패 버튼이 있을 때만 검사 결과 탭 이동을 검증합니다. 오류가 있는 문서에서 버튼을 없애고 `검사 통과`를 표시해도 통과합니다. 반려 건수와 기한 넘김도 확인하지 않습니다.  
근거 — `approvals.html` 642~647행은 반려 수, 검사 실패 수와 탭 이동, 기한 넘김 표시를 정의합니다.  
제안 — 기대 상태가 확정된 문서로 각 표시와 탭 이동을 단언합니다.

[TPG6B10-06] 높음 · [approvals-g6b10.spec.ts:1101](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:1101)  
문제 — `BH-approvals-047`은 변경 건수에 임의의 숫자를 허용하며 `배치만`, `진행 중 연결 신청`, `확정 차단`과 탭 이동을 확인하지 않습니다.  
근거 — `approvals.html` 635~640행은 배치 변경을 따로 세고 결재 단계에 따라 연결 신청 버튼을 달리 표시합니다.  
제안 — 배치 변경과 진행 중 연결 신청이 있는 모델을 준비해 단계별 건수, 버튼과 항목 탭 이동을 단언합니다.

[TPG6B10-07] 높음 · [approvals-g6b10.spec.ts:770](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:770)  
문제 — `BH-approvals-058`은 `변경` 칩 적용 후 항목 목록만 확인합니다. 같은 필터가 영향 탭 행까지 숨겨도 통과합니다.  
근거 — `approvals.html` 401~404행은 항목 행만 거르고 영향 탭 행은 유지합니다.  
제안 — 항목 칩 적용 전후에 영향 탭의 행 ID 또는 이름이 같은지 확인합니다.

[TPG6B10-08] 높음 · [approvals-g6b10.spec.ts:762](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:762) 및 876행  
문제 — `BH-approvals-057`, `065`의 빨간 배경 단언은 투명 여부나 다른 카드와의 차이만 확인합니다. 회색이나 파란색 배경도 통과합니다.  
근거 — `approvals.html` 32~33행은 반려 카드에 `--ds-red-100` 배경을 지정합니다.  
제안 — 반려 확정과 임시 표시 모두에서 목업의 위험 배경 토큰에 해당하는 색을 확인합니다.

[TPG6B10-09] 높음 · [approvals-g6b10.spec.ts:888](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:888)  
문제 — `BH-approvals-067`은 `그대로 둠`을 선택하지 않은 항목에서 반려를 취소합니다. 취소 후 그 선택이 남는 회귀를 잡지 못합니다.  
근거 — `approvals.html` 809행과 815행은 반려 취소 시 해당 항목에 저장된 `그대로 둠` 선택도 지웁니다.  
제안 — 의존 항목에서 `그대로 둠`을 선택한 뒤 반려 취소하고 다시 표시해 경고와 미처리 수가 돌아오는지 확인합니다.

[TPG6B10-10] 높음 · [approvals-g6b10.spec.ts:1127](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b10/e2e/behaviors/approvals-g6b10.spec.ts:1127)  
문제 — `BH-approvals-076`은 요약 라벨 위주로 검사합니다. 준수율·미준수·예외·변경 값이 틀리거나 숨겨진 제출 사본 해시가 사라져도 통과합니다.  
근거 — `approvals.html` 516~523행과 551~553행은 신청 시점 요약값과 제출 사본 내용 해시를 요구합니다.  
제안 — 제출 데이터에서 기대값을 정하고 각 요약값, 숨김 상태와 해시 일치를 단언합니다.