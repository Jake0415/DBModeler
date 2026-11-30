# Codex 검증 — 수정 4회차 (GPT-6.2 Sol · high, 2026-11-30)

## ① 기존 지적 판정

| ID | 판정 | 근거 |
|---|---|---|
| WR3-02 | 해결 | 예약된 옛 코드 `ZZZ`를 담당 값으로 둔 채 코드 `NEW`, 이름 `ZZZ`인 시스템을 열었습니다. 초기화 후 담당 값은 `ZZZ`였고 `NEW`의 `model.edit`는 거부됐습니다. [app.js:113](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:113) · [app.js:222](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:222) |
| WR3-03 | 해결 | 수동 버튼과 자동 정리가 공용 `sysPurge`를 호출합니다. 담당 배정, 사업, 시스템 목록, 감사 쓰기를 각각 한 번씩 막았을 때 시스템과 배정이 유지됐습니다. 정상 삭제에서는 코드 예약과 감사 1건을 확인했습니다. [settings.html:373](/D:/project/DBModeler/docs/ux/mockups/settings.html:373) · [app.js:383](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:383) |
| UX3-01 | 해결 | 엔터티 150개를 잇고 끝의 엔터티 하나를 빼자 연결 엔터티·자기 참조·보기까지 모두 선택에서 빠졌습니다. 관계를 직접 선택해 `lone`으로 넘기면 그 관계만 선택됐습니다. [app.js:2173](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2173) · [model.html:2521](/D:/project/DBModeler/docs/ux/mockups/model.html:2521) |
| WR4-01 | 부분 | 자동 삭제에서 감사 쓰기만 막은 기존 재현은 시스템·담당·사업·코드 예약을 모두 복원했습니다. 다만 시스템 목록에서 뺀 직후 `done.listed` 기록 전에 중단된 상태를 재개하면, 시스템은 사라진 채 담당·사업만 복원되고 코드 예약과 할 일 기록이 풀립니다. 이어서 옛 코드를 이름으로 가진 시스템에 기존 담당자의 편집 권한이 넘어가는 것까지 메모리에서 확인했습니다. [app.js:365](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:365) · [app.js:368](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:368) · [app.js:376](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:376) · [app.js:385](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:385) |
| WR4-02 | 부분 | 중단된 수동 영구 삭제 뒤 되살린 상태에서는 영역·작업본과 시스템이 유지됐습니다. 되살린 후 다시 30일 보관으로 보낸 상태에서는 이전 할 일 기록이 새 삭제 건에도 적용돼, 새 만료일 전에 영역·작업본과 시스템이 영구 삭제됐습니다. 재개 조건이 어느 삭제 건에서 생긴 기록인지 확인하지 않습니다. [app.js:299](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:299) · [app.js:376](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:376) |
| WR4-03 | 해결 | 이전 재현에서 기본 선택된 관계만 되돌리자 동료의 `NEW_ID` 연결이 유지됐고 FK 누락은 0건이었습니다. 시점의 자식 컬럼이 다른 관계에 묶인 경우에는 `fkHold: 1`과 기본 해제를 확인했습니다. 부모 키 자체를 함께 되돌리는 경우는 WR5-02에 기록했습니다. [app.js:2082](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2082) · [app.js:2135](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2135) |
| WR4-04 | 해결 | 150개 사슬에서 처음 전파한 결과와 그 결과를 다시 전파한 결과가 모두 선택 0건이었습니다. 시점 비교의 표시와 선택 적용은 같은 함수를 호출합니다. [app.js:2173](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2173) · [model.html:2516](/D:/project/DBModeler/docs/ux/mockups/model.html:2516) · [model.html:2535](/D:/project/DBModeler/docs/ux/mockups/model.html:2535) |
| UX2-02 | 해결 | 서버에서 이름을 바꾼 엔터티의 삭제 행과 종속 관계·FK 속성 행이 모두 기본 해제됐습니다. 비교 창에는 서버의 새 이름이 표시됐습니다. [model.html:2284](/D:/project/DBModeler/docs/ux/mockups/model.html:2284) · [model.html:2297](/D:/project/DBModeler/docs/ux/mockups/model.html:2297) |
| UX4-01 | 해결 | 기존 ‘일반 속성으로 남기기’ 재현에서는 엔터티 삭제를 선택하자 관계·FK 속성·보기 행이 함께 선택됐습니다. 적용 후 자식 컬럼과 설명은 남았고 FK 표시만 제거됐습니다. 함께 삭제된 관계도 적용 건수에 포함됐습니다. [model.html:2259](/D:/project/DBModeler/docs/ux/mockups/model.html:2259) · [model.html:2307](/D:/project/DBModeler/docs/ux/mockups/model.html:2307) · [model.html:2367](/D:/project/DBModeler/docs/ux/mockups/model.html:2367) |
| UX4-02 | 부분 | Admin의 삭제 시스템 선택을 유지하고, DDL 가져오기에 차단 안내와 비활성 버튼이 표시됐습니다. 트리와 시스템 홈에는 되살리기 링크가 있고 설정 목록에는 삭제 시스템이 포함됩니다. 일반 모델러가 삭제 시스템의 가져오기 주소를 열면 다른 시스템에 저장할 수 있습니다. WR5-03에 기록했습니다. [app.js:2815](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2815) · [system.html:119](/D:/project/DBModeler/docs/ux/mockups/system.html:119) · [settings.html:284](/D:/project/DBModeler/docs/ux/mockups/settings.html:284) |

## ② 새 발견

| ID | 심각도 | 파일:줄 | 내용 | 재현 | 고칠 방법 |
|---|---|---|---|---|---|
| WR5-01 | 높음 | [model.html:2305](/D:/project/DBModeler/docs/ux/mockups/model.html:2305) · [model.html:2268](/D:/project/DBModeler/docs/ux/mockups/model.html:2268) | 복구 비교가 FK **컬럼 삭제** 행까지 강제 선택합니다. 사용자가 체크를 풀어도 다시 선택되고, ‘일반 속성으로 남깁니다’라는 안내와 달리 적용하면 컬럼이 작업본에서 사라집니다. [계약 §9](/D:/project/DBModeler/docs/ux/review/work-cycle/02-contract.md:231) | 저장 실패 상태에서 관계 삭제 시 [FK 컬럼도 삭제]를 고릅니다. 복구 비교에서 관계를 고른 채 자식 컬럼 삭제 행의 체크를 풉니다. 메모리에서 체크가 다시 켜지고 적용 후 `REF_ID`가 삭제됐습니다. | 관계 삭제에 따라 FK 표시만 제거합니다. 컬럼 삭제나 다른 속성 값 변경은 별도 선택으로 유지하고, 체크를 푼 행은 보관본에 남깁니다. |
| WR5-02 | 높음 | [app.js:2085](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2085) · [app.js:2194](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2194) | 부모 키를 되돌리면서 이미 같은 관계에 속한 자식 FK의 `fkp`를 그대로 두어, 정상 모델의 확정 신청을 막습니다. [계약 §5](/D:/project/DBModeler/docs/ux/review/work-cycle/02-contract.md:141) | 김모델이 시점을 남긴 뒤 부모 키를 `OLD_ID`에서 `NEW_ID`로 바꾸고 관계의 자식 쪽 개수를 바꿉니다. 박설계가 자식 FK 설명을 고칩니다. 기본 선택으로 되돌리면 부모 키는 `OLD_ID`, 자식 `fkp`는 `NEW_ID`로 남습니다. 메모리에서 FK 누락이 0건에서 1건으로 늘었습니다. | 선택을 적용한 뒤의 부모 키를 안정 ID로 확인합니다. 같은 키의 이름이 돌아가면 자식의 `fkp`만 맞추고 설명은 유지합니다. 연결을 확정할 수 없으면 저장 전에 선택을 다시 확인받습니다. |
| WR5-03 | 높음 | [app.js:862](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:862) · [import.html:70](/D:/project/DBModeler/docs/ux/mockups/import.html:70) · [import.html:340](/D:/project/DBModeler/docs/ux/mockups/import.html:340) · [import-excel.html:123](/D:/project/DBModeler/docs/ux/mockups/import-excel.html:123) | 삭제 시스템을 지정한 가져오기 주소에서 두 가져오기 화면이 대체 시스템을 대상으로 잡습니다. 사용자가 삭제 시스템 안내 없이 다른 시스템에 새 업무 영역을 만들 수 있습니다. [계약 §8-1](/D:/project/DBModeler/docs/ux/review/work-cycle/02-contract.md:205) | `RQMS`와 `ZZZ`를 맡은 모델러가 `RQMS`를 선택한 상태에서, 30일 보관 중인 `ZZZ`의 `import.html?system=ZZZ`를 엽니다. DDL 읽기와 가져오기 버튼을 실행하자 메모리 저장소의 `RQMS`에 새 영역이 생겼습니다. | 주소에서 요청한 시스템과 화면 탐색용 대체 시스템을 구분합니다. 요청한 시스템이 삭제·중지 상태면 두 가져오기 화면에서 이유를 표시하고 쓰기를 차단합니다. |

작업 트리 파일 수정 없이 Node 메모리 저장소와 DOM 모형에서 재현했습니다. 목업 서버가 제공하는 관련 파일 6개의 작업 트리 일치와 스크립트 구문 검사, `git diff --check`를 확인했습니다. 실제 브라우저 화면은 검증 범위에 포함되지 않았습니다.

**해결 7 · 부분 3 · 미해결 0 / 새 치명 0 · 높음 3**
