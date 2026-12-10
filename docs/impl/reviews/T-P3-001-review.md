• 치명 0 · 높음 2 · 중간 3 · 낮음 0
  [TP3001-01] 높음 · model-work.openapi.json (packages/api-client/contract/fragments/model-work.openapi.json:224)
  문제 · modelVersionsSetWork, modelVersionsStartNext, modelCheckpointRestore, stdAlignPreview, stdAlignApply의 409 스키
  마가 SESSION_ACTOR_MISMATCH 본문을 허용하지 않습니다.
  근거 · T-P3-001 변경 4와 API 계약 §1은 실제 오류 본문을 응답 계약에 담도록 요구합니다. 현재 다섯 연산은 새 오류를 설명
  에만 적었습니다.
  제안 · 기존 409 스키마에 행위자 거절 분기를 추가하고 missing과 mismatch 본문을 검증합니다.
  [TP3001-02] 높음 · contract-check.ts (packages/api-client/src/contract-check.ts:52)
  문제 · ContractContext.actorRule로 입력 경로와 무관하게 C14를 끄거나 검사 대상을 바꿀 수 있습니다. 공용 시험 문맥도
  null로 끕니다.
  근거 · D-092 덧붙임 2는 서버 문서 입력에만 예외를 허용하고 조각과 시험 문서에는 항상 적용하도록 정했습니다.
  제안 · 예외를 서버 문서 경로를 확인하는 CLI 분기에 한정하고, 나머지 시험은 C14가 켜진 상태로 검증합니다.
  [TP3001-03] 중간 · contract-check.ts (packages/api-client/src/contract-check.ts:437)
  문제 · C14가 명시적인 responses['409']를 확인하지 않아 4XX나 default만 있어도 통과합니다.
  근거 · D-092 덧붙임 2가 요구한 409 응답 칸은 범위 응답을 허용하는 C7만으로 강제되지 않습니다.
  제안 · C14에서 409 응답 칸을 직접 검사하고 범위 응답만 있는 시험을 추가합니다.
  [TP3001-04] 중간 · fetch.ts (packages/api-client/src/fetch.ts:116)
  문제 · 공용 또는 요청별 headers의 행위자 값이 공급 함수의 빈 값, GET·HEAD, 로그인·로그아웃에서도 남습니다.
  근거 · T-P3-001 변경 3은 대상 쓰기에만 현재 공급 값으로 헤더를 붙이도록 정합니다.
  제안 · 병합한 헤더에서 행위자 값을 지우고, 대상 쓰기에 유효한 공급 값이 있을 때만 설정합니다.
  [TP3001-05] 중간 · actor.ts (packages/domain/src/actor.ts:89)
  문제 · 판정 함수가 단일 문자열만 받으며, 쉼표로 합쳐진 복수 헤더도 형식 검사에서 걸러지지 않습니다.
  근거 · F-721의 단일 행위자 확인을 002에서 일관되게 적용하려면 복수 값의 거절 규칙이 필요합니다.
  제안 · 복수 헤더의 거절 규칙을 계약에 명시하고 배열형과 결합형을 시험으로 고정합니다.
  9개 조각의 쓰기 29개에 필수 헤더·오류 코드·409 응답 칸이 있습니다. 서버 문서에만 있는 비밀번호 변경과 IAM 쓰기 6개도 대
  상이며, 로그인·로그아웃은 제외됩니다. 409 문구와 detail.reason, FormData 도우미, F-723 단언을 확인했습니다. 커밋에
  RED→GREEN 집계가 있으며 원출력 확인과 시험 실행은 하지 않았습니다. outcome failed

## 재리뷰 1 (0974f4d5)
치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP3001-01 고쳐짐.** 지정된 5개 operation의 409 스키마가 `SESSION_ACTOR_MISMATCH`의 `missing`과 `mismatch`를 모두 받습니다. 기존 409 분기는 그대로 유지되며 오류 코드가 새 `oneOf` 분기와 겹치지 않습니다. 나머지 24개 대상 operation도 공통 `ApiError`로 두 본문을 받습니다.
- **TP3001-02 고쳐짐.** `checkContract`는 문맥 값과 관계없이 C14를 적용합니다. 실제 CLI 호출은 읽은 파일의 경로가 `DEFAULT_INPUT`일 때만 C14 위반을 걸러냅니다.
- **TP3001-R1-01 · followup 후보** · [shared.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-001/packages/api-client/src/cli/shared.ts:53) · `runCheck`를 직접 호출하면 문서 객체와 경로를 따로 넘길 수 있습니다. [기존 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-001/packages/api-client/test/cli.test.ts:215)도 시험 객체에 `DEFAULT_INPUT`을 넘겨 예외를 확인합니다. 예외를 유지하는 동안에는 파일을 읽은 경로와 검사 문서를 같은 호출에서 결정하면 이 여지를 없앨 수 있습니다.

`c8aee24b..0974f4d5`를 정적으로 검토했습니다. 테스트 실행은 생략했습니다. D-092 덧붙임 4에 따라 앱 계약 대조 시험 4개는 T-P3-002 병합 시 맞추는 항목입니다. **outcome `succeeded`**
