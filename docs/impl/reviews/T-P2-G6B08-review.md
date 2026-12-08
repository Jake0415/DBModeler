치명 0 · 높음 11 · 중간 1 · 낮음 0

**outcome** `failed` · `815df0d...e94a2e5` 정적 리뷰. 추적 대상 70개 중 44개가 새 시험 제목에 있습니다. diff는 지정된 시험 파일 하나만 추가했고 `git diff --check`는 종료 코드 0이었습니다. Playwright는 실행하지 않았습니다.

[TPG6B08-01] 높음 · [dictionary-g6b08.spec.ts:173](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:173)  
문제 — 내려받기 `013–015`, `019`, 더 보기 `020`, 버전 엑셀 `086`에 시험이 없습니다.  
근거 — `dictionary.json`과 `requirements.json`의 해당 행.  
제안 — 내려받기 메뉴의 포커스·안내·비활성·해시, 더 보기 메뉴의 링크·닫기, 버전 엑셀 알림을 검증하세요. `020`의 P3 링크는 배정 재검토에 포함하세요.

[TPG6B08-02] 높음 · [dictionary-g6b08.spec.ts:230](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:230)  
문제 — 최근 변경·전체 보기 `031–032`, 상태·그룹·적용 범위·변경일·길이 `039–043`, 원본 폐기 포함 `045`에 시험이 없습니다.  
근거 — `dictionary.json` 해당 행, 목업 `dictionary.html:285–320`.  
제안 — 조건별로 포함·제외될 항목을 마련해 결과를 검증하세요. `040`의 그룹 관리 화면 의존성은 P3 배정 근거와 함께 기록하세요.

[TPG6B08-03] 높음 · [dictionary-g6b08.spec.ts:395](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:395)  
문제 — 공통 편집 칸이 없을 때의 알림 `068`과, 사용처가 있는 항목의 타입·도메인 변경 경고 `109`에 시험이 없습니다.  
근거 — `dictionary.json`의 `068`, `109`, 목업 `dictionary.html:552`, `756`.  
제안 — 각 경고를 유발하는 조건을 만들고 문구를 단언하세요. 해당 조건이 P2에서 성립할 수 없다면 행별로 배정 재검토 근거를 남기세요.

[TPG6B08-04] 높음 · [dictionary-g6b08.spec.ts:543](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:543)  
문제 — `062`, `064`는 첫 500행까지만 머리 체크로 선택한다는 경계를 검증하지 않습니다. 대량 시험은 210건에서 전체 선택 버튼을 기대하므로 목업의 500행 기준과도 다릅니다.  
근거 — `dictionary.json`의 `062`, `064`, 목업 `dictionary.html:297`, `326–335`.  
제안 — 결과를 500건 넘게 만들고, 머리 체크 직후에는 화면에 그린 선택 가능 항목만, 전체 선택을 누른 뒤에는 나머지 선택 가능 항목도 선택되는지 단언하세요.

[TPG6B08-05] 높음 · [dictionary-g6b08.spec.ts:286](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:286)  
문제 — `046`은 출처만 설정합니다. 초기화가 상태·그룹·적용 범위·변경일·길이·도메인 연결·원본 폐기 조건을 그대로 둬도 통과합니다.  
근거 — `dictionary.json`의 `046`, 목업 `dictionary.html:405–410`.  
제안 — 초기화 대상 조건을 실제로 설정하고 각 조건이 기본값으로 돌아가는지 단언하세요.

[TPG6B08-06] 높음 · [dictionary-g6b08.spec.ts:395](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:395)  
문제 — `069`는 단어 두 건만 고르고 `arrayContaining`을 씁니다. 필수 칸인 `단어명`이 빠지거나 공통이 아닌 칸이 추가돼도 통과합니다.  
근거 — `dictionary.json`의 `069`, 목업 `dictionary.html:746–758`, `assets/app.js:1100`.  
제안 — 서로 다른 종류를 골라 편집 옵션이 정확히 교집합인지 검증하세요.

[TPG6B08-07] 높음 · [dictionary-g6b08.spec.ts:479](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:479)  
문제 — `075`, `076`, `097` 모두 모델에서 쓰는 용어를 준비하지 않습니다. 모델에서 쓰는 용어까지 삭제 담기를 막는 회귀를 잡지 못합니다.  
근거 — `dictionary.json`의 `075`, `076`, `097`에 명시된 FB-4 예외, 목업 `dictionary.html:395–397`.  
제안 — 저장된 작업 모델에서 용어를 실제로 쓰게 하고, 개별 삭제의 영향 안내와 일괄 삭제에서 해당 용어가 담기는지 검증하세요.

[TPG6B08-08] 높음 · [dictionary-g6b08.spec.ts:558](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:558)  
문제 — `099`의 공통 용어 복사는 이름·선택 영역·알림만 확인합니다. 도메인 값이 복사되지 않거나 분석이 실행되지 않아도 통과합니다.  
근거 — `dictionary.json`의 `099`, 목업 `dictionary.html:571–579`.  
제안 — 복사 원본의 도메인과 복사 직후 분석 결과를 단언하세요.

[TPG6B08-09] 높음 · [dictionary-g6b08.spec.ts:677](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:677)  
문제 — `114`는 반영 뒤 두 행이 `변경`인지 확인합니다. 실제 변경 행에 잘못된 약어가 담기거나 수정하지 않은 칸이 함께 담겨도 통과합니다.  
근거 — `dictionary.json`의 `114`, 목업 `dictionary.html:558–566`.  
제안 — 단어와 연쇄 변경 용어의 바구니 행에서 영문약어명 전후 값과 변경 칸 집합을 단언하세요.

[TPG6B08-10] 높음 · [dictionary-g6b08.spec.ts:756](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:756)  
문제 — `118`은 바구니 건수와 선택한 시스템 이름이 토스트에 나오는지만 확인합니다. 바구니 항목이 기관 공통으로 저장돼도 통과합니다.  
근거 — `dictionary.json`의 `118`, 목업 `dictionary.html:596–597`.  
제안 — 저장된 바구니 항목을 다시 열거나 API로 읽어 실제 적용 범위를 단언하세요.

[TPG6B08-11] 높음 · [dictionary-g6b08.spec.ts:803](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:803)  
문제 — `121`은 500ms 지연을 확인하지 않습니다. `122`는 공백 없는 `단어+단어`와 문자 `✓`를 기대하지만, 목업은 `단어 + 단어`와 체크 아이콘을 표시합니다. `? 의심 · 1음절`도 검증하지 않습니다.  
근거 — `dictionary.json`의 `121–122`, 목업 `dictionary.html:646–655`, `assets/app.js:2571`.  
제안 — 500ms 전후를 나눠 단언하고, 구분자와 체크 아이콘은 목업대로 검증하세요. 1음절 의심 사례도 추가하세요.

[TPG6B08-12] 중간 · [dictionary-g6b08.spec.ts:194](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b08/e2e/behaviors/dictionary-g6b08.spec.ts:194)  
문제 — `002–011`은 시험이 없고, `012`는 신청만, `117`은 P2 종류 칩만 검사합니다. 추적표의 P2 배정에 P3 동작이 섞여 있습니다.  
근거 — `requirements.json`의 해당 행과 영구 삭제 `100–104`, `01-task-list.md:183`, `190`의 P3 공표·코드 신청 배정.  
제안 — 공표 `002–011`과 `012`의 공표·영구 삭제, `117`의 코드·코드값 분기를 배정 재검토로 기록하고 P2에서 검사할 분기를 명시하세요.