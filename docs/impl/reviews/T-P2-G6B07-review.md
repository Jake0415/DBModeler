치명 0 · 높음 13 · 중간 1 · 낮음 0

결과 `failed`. 지정 diff의 E2E 파일 두 개를 정적으로 검토했습니다. 지시서 60개 행 중 장부에서 재배정·제외된 9개를 뺀 51개에 시험 제목 태그가 있습니다. Playwright는 실행하지 않았습니다.

[TPG6B07-01] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:464)  
문제 — BH-model-523·492는 `aria-disabled="true"`를 확인한 뒤 `toBeEnabled()`를 요구해 이유 토스트 단언까지 도달할 수 없습니다. BH-model-523의 확정본·동기화 중 경로도 빠져 있습니다.  
근거 및 제안 — `model.json` 두 행과 목업 `model.html:2437,2536`, `assets/app.js:1883,1895`. HTML `disabled` 속성의 부재와 실제 키보드 활성화 후 이유 토스트를 확인하고, 동기화 중에는 두 되돌리기 버튼이 막히는지 확인합니다.

[TPG6B07-02] 높음 · [model-g6b07-a.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-a.spec.ts:642)  
문제 — BH-model-511은 편집 중인 버전에서 30일 경과만 검사합니다. 확정된 버전의 보관본 정리와 결재 중 보관본의 비교 전용 동작이 빠져 있습니다.  
근거 및 제안 — `model.json` BH-model-511, `assets/app.js:2008–2019`. 같은 보관본을 결재 중에 열어 비교만 가능한지, 확정 직후 30일이 지나기 전에 열어 정리되는지 확인합니다.

[TPG6B07-03] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:224)  
문제 — BH-model-464의 정상 경로는 중간 키를 미리 채운 뒤 마지막 관계 한 개를 추가합니다. FK가 바로 아래 자식에만 전달되는 구현도 통과합니다.  
근거 및 제안 — `model.json` BH-model-464. 기존 식별 관계 사슬의 상류에서 키를 추가하고 중간 자식과 마지막 자식까지 같은 키가 전달됐는지 확인합니다.

[TPG6B07-04] 높음 · [model-g6b07-a.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-a.spec.ts:424)  
문제 — BH-model-471은 신청 거절 응답에서 중복 종류 하나만 나와도 통과합니다. 승인 재검사는 호출하지 않습니다.  
근거 및 제안 — `model.json` BH-model-471. 세 중복 종류 각각을 독립적으로 재현하고 신청·승인 재검사가 동일한 중복을 막는지 확인합니다.

[TPG6B07-05] 높음 · [model-g6b07-a.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-a.spec.ts:273)  
문제 — BH-model-530·531·535는 미저장 편집의 완료 거절, DA 결재 후보와 영역 담당의 참조 알림, 신청 후 저장된 작성 완료 상태를 확인하지 않습니다. 신청 시험은 ‘검토 중’ 배지만 봅니다.  
근거 및 제안 — `model.json` 세 행과 `model.html:337–345`. 미저장 상태에서 완료를 시도하고, 대상 계정에서 알림을 읽고, 완료 표시 없이 신청한 뒤 저장된 작성 상태를 확인합니다.

[TPG6B07-06] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:597)  
문제 — BH-model-467·502는 해시 형식과 결재 화면의 접두사, 검사 필드 자료형, 응답 안의 `"pm"` 문자열을 검사합니다. 다른 사본의 해시나 물리 모델, 틀린 검사 건수도 통과할 수 있습니다.  
근거 및 제안 — `model.json` 두 행, `model.html:1521–1524`, `ddl.html:126–129`. 마지막 저장 리비전의 사본 내용과 검사값을 대조하고, 그 사본의 SHA-256을 결재 상세·DDL·산출물에서 비교합니다. 동기화 대기의 신청·승인 판정도 확인합니다.

[TPG6B07-07] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:663)  
문제 — BH-model-468의 부정 정규식은 변경 종류 필드가 누락돼도 통과합니다. ALTER DDL이 이름 변경을 삭제·추가로 처리하는지도 확인하지 않습니다.  
근거 및 제안 — `model.json` BH-model-468. 동일 ID 행의 변경 종류와 변경 전후 이름을 단언하고, ALTER DDL에 이름 변경이 반영되는지 확인합니다.

[TPG6B07-08] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:688)  
문제 — BH-model-508의 ‘새 컬럼 없음’은 컬럼을 추가하지 않아 검증되지 않습니다. BH-model-500은 반영 뒤 삭제만 확인하고, BH-model-501은 제목 이외의 묶음 내부 요소에 초점이 있어도 통과합니다.  
근거 및 제안 — `model.json` 세 행과 `model.html:2607–2617`. 추가·수정·삭제를 만든 뒤 물리 보기와 작업본 DDL을 반영 전·후·취소 후에 비교하고, 동기화 제목 `summary`에 직접 초점을 단언합니다.

[TPG6B07-09] 높음 · [model-g6b07-a.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-a.spec.ts:452)  
문제 — BH-model-525는 물리 반영 대기 항목을 만들지 않고 화면에 표시된 막음 수를 기대값으로 사용합니다. 대기 건을 ‘신청 전 풀 것’에 더하지 않아도 통과합니다.  
근거 및 제안 — `model.json` BH-model-525, `model.html:477–495`. 막음과 물리 반영 대기를 함께 만들고 머리 합계, 경고 수, 신청 버튼의 대기 건수 문구를 각각 확인합니다.

[TPG6B07-10] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:784)  
문제 — BH-model-518은 두 항목을 모두 선택한 채 취소합니다. 선택을 무시하고 가져오기 묶음 전체를 지워도 통과합니다.  
근거 및 제안 — `model.json` BH-model-518, `model.html:2502–2521`. 가져온 뒤 수정한 행을 기본 미선택으로 남겨 두고, 두 번째 확인 후 선택한 ID만 지움 표시되고 나머지 ID는 유지되는지 확인합니다.

[TPG6B07-11] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:837)  
문제 — BH-model-522는 실행자 토스트, 화면에서 사라진 동료 엔터티, 감사만 확인합니다. 공동 편집자 통지가 없어도 통과합니다.  
근거 및 제안 — `model.json` BH-model-522, `model.html:2582`. 이미 접속한 동료 세션에서 모델·버전이 든 되돌리기 알림과 되돌린 상태를 확인합니다.

[TPG6B07-12] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:895)  
문제 — BH-model-536은 검증 행 존재만 확인해 경고로 내려가도 통과합니다. BH-model-537은 조회한 문자열에 용어 ID가 남아 있는지만 검사해 사본의 다른 값이 바뀌어도 통과합니다.  
근거 및 제안 — `model.json` BH-model-536·537, `model.html:582–583`. 미준수 집계와 신청 차단을 확인하고, 용어 삭제 전후에 사본의 해당 속성 전체를 비교하고 상세 설명을 단언합니다.

[TPG6B07-13] 높음 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:422)  
문제 — BH-model-516은 대표 엔터티 하나의 제거만 확인합니다. 같은 묶음의 관계·보기 배치가 남거나 확인 창을 연 뒤 변경된 저장본을 그대로 지워도 통과합니다.  
근거 및 제안 — `model.json` BH-model-516. 묶음 전체의 제거를 확인하고, 확인 창이 열린 동안 저장본을 바꿔 최신 내용을 다시 보여 주며 멈추는지 확인합니다.

[TPG6B07-14] 중간 · [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b07/e2e/behaviors/model-g6b07-b.spec.ts:716)  
문제 — 물리 반영 시험은 앞 시험의 논리 편집에 의존합니다. 앞 시험이 편집 전에 실패하거나 반영 시험만 실행하면 필요한 대기 상태가 없습니다.  
근거 및 제안 — 같은 파일 688–697행과 716–720행. 반영 시험에서 필요한 논리 변경을 직접 준비합니다.