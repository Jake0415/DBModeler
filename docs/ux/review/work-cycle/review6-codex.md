# Codex 검증 — 수정 5회차(마지막) (GPT-6.2 Sol · high, 2026-11-30)

## ① 기존 지적 판정

| ID | 판정 | 근거 |
|---|---|---|
| WR4-01 | 해결 | 시스템이 이미 목록에서 빠진 상태로 재개하자 코드 예약을 유지하고 사용자·사업 배정 정리와 감사 기록을 마쳤습니다. 사용자 배정, 사업 배정, 감사 기록 쓰기를 각각 한 번씩 실패시킨 경우에도 시스템과 배정이 복원됐습니다. [app.js:388](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:388) · [app.js:406](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:406) |
| WR4-02 | 부분 | 순차적으로 되살린 뒤 다시 30일 보관하면 영역·시스템 모두 새 만료일까지 보존됐습니다. 다만 영역 영구 삭제 재개가 표식을 읽은 직후 다른 탭에서 되살리면, 재개한 탭이 영역과 작업본을 삭제했습니다. 저장 실패 없이 두 탭의 실행 순서를 메모리에서 재현했습니다. [app.js:304](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:304) · [app.js:320](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:320) · [system.html:156](/D:/project/DBModeler/docs/ux/mockups/system.html:156) |
| UX4-02 | 해결 | Admin은 보관된 시스템을 열어 설정의 되살리기로 이동할 수 있습니다. 모델러가 같은 주소를 열면 요청한 시스템과 현재 보는 시스템을 트리 안내와 토스트에 표시합니다. [app.js:895](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:895) · [app.js:3014](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:3014) · [app.js:3777](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:3777) · [settings.html:353](/D:/project/DBModeler/docs/ux/mockups/settings.html:353) |
| WR5-01 | 부분 | 컬럼 자체를 지운 행은 체크를 풀면 컬럼이 남고 FK 표시만 떨어졌습니다. 보관본에서 FK 표시를 떼면서 같은 컬럼의 물리명도 바꾼 경우에는 체크를 풀어도 행이 다시 선택됐고, 적용하면 물리명까지 바뀌었습니다. 계약 §9는 FK 표시만 바뀐 행을 자동 선택하도록 정합니다. [model.html:2309](/D:/project/DBModeler/docs/ux/mockups/model.html:2309) · [model.html:2330](/D:/project/DBModeler/docs/ux/mockups/model.html:2330) · [계약 §9](/D:/project/DBModeler/docs/ux/review/work-cycle/02-contract.md:236) |
| WR5-02 | 부분 | 부모 키나 자식 FK 하나만 되돌리는 기존 재현에서는 `fkFix`가 연결을 맞췄습니다. 다만 복합 PK의 A를 `KEY_A → KEY_B`, B를 `KEY_B → TMP_B`로 바꾼 작업본에서 부모 A와 자식 B만 시점 값으로 되돌리면 두 FK가 모두 `KEY_A`를 가리킵니다. 메모리에서 FK 검사 결과가 `ok`에서 `miss`로 바뀌었습니다. [app.js:2255](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2255) · [계약 §5](/D:/project/DBModeler/docs/ux/review/work-cycle/02-contract.md:144) |
| WR5-03 | 부분 | DDL·엑셀 모두 새 가져오기를 막고 대체 시스템을 안내합니다. 그러나 같은 주소의 [가져오기 이력]에서 [가져오기 취소]를 확정하면 대체 시스템의 엔터티가 지운 항목으로 이동합니다. 두 화면의 처리기를 메모리에서 실행해 작업본 리비전이 `1 → 2`로 바뀌는 것을 확인했습니다. [import.html:390](/D:/project/DBModeler/docs/ux/mockups/import.html:390) · [import-excel.html:685](/D:/project/DBModeler/docs/ux/mockups/import-excel.html:685) · [계약 §8-1](/D:/project/DBModeler/docs/ux/review/work-cycle/02-contract.md:210) |

## ② 새 발견

| ID | 심각도 | 파일:줄 | 내용 | 재현 | 고칠 방법 |
|---|---|---|---|---|---|
| WR6-01 | 치명 | [app.js:382](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:382) · [app.js:410](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:410) · [app.js:618](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:618) | 되살리기가 코드 예약과 할 일 기록을 걷은 뒤에도 진행 중인 영구 삭제가 성공합니다. 시스템은 사라지고, 이전 담당 배정은 남고, 코드는 예약에서 풀립니다. [계약 §8-1](/D:/project/DBModeler/docs/ux/review/work-cycle/02-contract.md:205) | 보관 기간 중인 빈 시스템에서 Admin 탭 A가 [영구 삭제]를 진행합니다. A가 목록에서 빼기 직전에 탭 B의 [되살리기]가 완료되도록 실행 순서를 맞추면 두 작업 모두 성공을 반환합니다. 저장 실패를 주입하지 않고 메모리에서 재현했습니다. | 같은 시스템의 되살리기와 영구 삭제를 직렬화합니다. 목록에서 빼기 직전에 현재 삭제 상태, `purging`과 `tok`의 일치, 코드 예약을 함께 확인하고 조건이 바뀌었으면 삭제를 중단합니다. |

목업 서버의 관련 응답 6개가 작업 트리와 일치했습니다. 스크립트 15개 문법 검사와 `git diff --check`를 통과했습니다. 화면 동작은 브라우저 대신 메모리에서 화면 처리기를 실행해 검증했습니다.

**해결 2 · 부분 4 · 미해결 0 / 새 치명 1 · 높음 0**
