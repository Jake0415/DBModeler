# 목업 상태 E2E

`npm run e2e:states:gen`으로 `mockup-states.spec.ts`를 재생성한다. 상태 ID·단계·작업은 추적표, 상태 URL과 이름은 화면 목록, 시험 계정은 `expected-roles.json`을 따른다. P1 상태는 실행하며 뒤 단계는 배정 단계와 작업이 적힌 `fixme`로 수집한다.

## 목업 사용자와 시험 계정

| 목업 사용자 | 시험 계정 | 근거 및 적용 범위 |
|---|---|---|
| `kim` | `tmulti` | 모델러·DA 겸임. RQMS 편집·수집의 등가 상태는 ERP로 대체한다. `MS-term-wizard-1·2`는 ERP 치환 후 같은 인사관리 사례이며, 두 상태 모두 `fixme`로 둔다. F-238 결정 대기 — 두 업무 영역 계정 필요. |
| `park` | `tmod` | 외주 모델러, 사업 PJ-01. 시험 계정의 담당은 ERP다. 명시된 사전 조회 상태를 시험한다. |
| `lee` | `tadm` 또는 `tda` | 목업은 DA·Admin 겸임이다. 설정·수집 원천 관리는 `tadm`, 도메인·타입·검수·후보·공통표준·감사 로그의 DA 상태는 `tda`를 쓴다. |
| `hyun` | `town` | 기관 담당자. 최종 승인과 카탈로그 조회 상태를 시험한다. 시드 계정의 승인 범위는 ERP다. |
| `choi` | `town` 또는 `tmodin` | 각각 기관 담당자와 내부 모델러 권한을 대표한다. 두 권한을 함께 가진 시험 계정이 없고 현재 해당 목업 사용자를 지정하는 상태 URL은 없다. |
| `jung` | `tbiz` | 업무 담당자, ERP의 인사관리(`e_hr`) 할당. 상태 목록에 `as=jung`은 없으며 `dict.request`를 허용하는 사전 신청 상태를 함께 확인한다. |

사용자·역할·범위 근거는 [목업 app.js 28–34행](../../docs/ux/mockups/assets/app.js#L28-L34), [기본 사용자 선택 69–73행](../../docs/ux/mockups/assets/app.js#L69-L73), [시드 계정 25–39행](../../packages/domain/src/test-accounts.ts#L25-L39), [권한표 9–59행](../../docs/impl/rbac-matrix.md#L9-L59), [시험 계획 §4](../../docs/impl/03-test-plan.md#4-시험-데이터--계정)이다.

- 사용자 지정이 없는 상태의 대표는 목업 기본 사용자 `kim`에 대응하는 `tmulti`다. 사전 기본·검색·변경 내역에는 `dict.view`만 있는 `tview`를 추가하고, 도메인 신청·직접 등록에는 `dict.request`가 있는 `tbiz`를 추가한다. [권한표 103–104행](../../docs/impl/rbac-matrix.md#L103-L104)
- `MS-error-1`과 `MS-settings-3`은 `settings` 권한이 없는 `tmulti`로 403을 확인한다. 로그인 및 로그아웃·세션 만료 화면은 익명 세션으로 열며 `@tmulti`는 그 상태의 대표 사례를 식별한다. 인증 상태는 공통 로그인 fixture에서 만든 `storageState`를 새 컨텍스트에 넘긴다. [권한표 142–143행](../../docs/impl/rbac-matrix.md#L142-L143), [오류 목업](../../docs/ux/mockups/error.html), [공통 인증 fixture](../fixtures/account-auth.ts)
- `MS-model-1`, `MS-standardize-1~3`, `MS-term-wizard-1`은 ERP 인사관리로, `MS-db-catalog-1~3·7~9`는 ERP 카탈로그로 대체한다. 기준 이미지는 원래 목업 상태를 사용하므로 ERP 대체에 따른 차이도 수치에 포함된다. [계정 표 13–23행](../../docs/impl/rbac-matrix.md#L13-L23), [시험 계획 §4](../../docs/impl/03-test-plan.md#4-시험-데이터--계정)
- `MS-import-excel-2`는 ‘오류가 있는 예시’를 고르고 ‘다음: 검사 · 미리보기’를 누른다. 기준 이미지 인덱스가 두 상태를 같은 URL로 묶으면 실제 검증 화면과 기본 목업 이미지의 차이가 첨부된다. [엑셀 목업 73행](../../docs/ux/mockups/import-excel.html#L73), [예시 선택 처리 790–792행](../../docs/ux/mockups/import-excel.html#L790-L792), [목업 기준 이미지 인덱스 생성](../../scripts/mockup-baseline.mjs#L97-L103)
- `MS-db-catalog-1·6`은 ERP의 검증·개발 원천을 각 상태에 사용한다. 화면이 활성화되면 관리자가 원천을 준비하고, 검증 원천에는 모델러가 CSV로 판을 저장한다. 수집 이력에서 판 목록과 빈 상태를 각각 확인한다. [C1 계약 §2–5](../../docs/ux/review/customer-feedback-1201/03-c1-contract.md)

## 스크린샷과 실행 증거

`e2e/baseline/mockups/`의 `index.json`으로 상태별 PNG와 중복 기준을 찾는다. 실행 첨부에는 앱·목업·차이 PNG와 RGBA 채널 중 하나라도 값의 차이가 16을 넘는 픽셀의 비율이 담긴다. 이미지의 크기가 다르면 큰 쪽의 가로·세로를 사용하고 없는 픽셀은 투명으로 처리한다. 비교 실패 또는 기준 이미지 부재는 비교 불가 첨부로 남긴다. 스크린샷 비교는 관문 판정에 반영하지 않는다.

로그인 단계의 trace·자동 스크린샷·영상은 끈다. 본 화면의 수동 스크린샷과 콘솔·페이지 오류 건수는 시험별 첨부에서 확인한다.
