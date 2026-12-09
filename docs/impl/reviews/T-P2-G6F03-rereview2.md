치명 0 · 높음 2 · 중간 1 · 낮음 1

T-P2-G6F03 재리뷰 2 · `9150f97...32b3193` · outcome `failed`

- **TPG6F03-R1-05 고쳐짐.** 이름은 미확인이 아닌 일치 조각만 바꾸므로 `고객사` 안의 `고객`은 유지됩니다. 분해 결과가 없으면 자동 행에서 제외하고 직접 확인을 안내합니다. 비조합 약어의 부분 문자열 치환은 이름에서 구성 단어가 확인된 용어에만 적용되며, 목업 `assets/app.js:1110–1115`와 같습니다. [cascade.ts](apps/web/src/pages/dictionary/request/cascade.ts#L50)
- **TPG6F03-R1-08 고쳐짐.** 조회 전용 바구니, 서버 검사 403, 신청 403이 `requestDenyText()`를 공유합니다. 권한명과 역할명은 `PERMS`와 `ROLE_NAME`에서 가져옵니다. [submit.ts](apps/web/src/pages/dictionary/request/submit.ts#L103)
- **TPG6F03-R1-10 안 고쳐짐.** 문맥·버전 응답 뒤에 대상의 종류·ID·버전과 입력값을 비교합니다. 같은 값으로 다시 그리면 서명이 유지되고 `chgBusy`는 `finally`에서 풀립니다. 바구니 패널 전체를 닫으면 이전 서명이 그대로 남습니다. [RequestPanel.tsx](apps/web/src/pages/dictionary/request/RequestPanel.tsx#L357)

**막는 지적**

- **[TPG6F03-R2-01] 높음 · R1-10 미해결.** 용어 버전 조회 중 상단의 **바구니 닫기**를 누르면 패널이 언마운트됩니다. 응답이 도착하면 이전 패널의 `fresh()`가 참을 반환해 단어 변경과 자동 행이 저장됩니다. 수정 2 지시서 R1-10에 따라 폼이 닫힌 뒤 응답은 버려야 합니다. 패널이 사라질 때 진행 중인 반영을 무효화하고, 패널 전체를 닫는 경로를 시험에 추가하세요. [RequestPanel.tsx](apps/web/src/pages/dictionary/request/RequestPanel.tsx#L385) · [DictionaryPage.tsx](apps/web/src/pages/dictionary/DictionaryPage.tsx#L1006)
- **[TPG6F03-R2-02] 높음 · 이번 수정이 만든 회귀.** 참조 60건 중 1건만 읽었고 그 1건도 분해할 수 없으면, 반영 알림에는 그 1건의 직접 확인만 표시돼 읽지 못한 59건이 빠집니다. 수정 1 지시서 TPG6F03-05의 참조 잘림 안내를 유지하도록 두 안내를 함께 표시하세요. [RequestPanel.tsx](apps/web/src/pages/dictionary/request/RequestPanel.tsx#L427)

**참고**

- **[TPG6F03-R2-03] 중간.** 403 시험 3곳이 구현 함수의 반환값을 기댓값으로 사용합니다. 별도 시험이 권한명과 허용 역할의 포함 여부를 확인하지만, 허용되지 않은 역할이 추가돼도 통과합니다. `PERMS`와 `ROLE_NAME`으로 기대 문구를 독립적으로 구성해 전체를 비교하면 이 경우를 잡을 수 있습니다. 분해 불가 시험은 빈 자동 행과 직접 확인 안내를 각각 검증합니다. [dict-request-fix6.test.ts](apps/web/test/dict-request-fix6.test.ts#L299)
- **[TPG6F03-R2-04] 낮음.** 빈 구분자 시험은 `cascadeOf`에만 `sep: ''`를 주므로 분석 포트는 `_`로 계산한 조합 약어를 반환합니다. 분석 정책과 연쇄 계산에 같은 구분자를 적용해야 목업의 빈 구분자 동작을 검증할 수 있습니다. [dict-request-g6f03.test.ts](apps/web/test/dict-request-g6f03.test.ts#L105)

지정 커밋의 diff와 관련 소스·시험을 읽어 판정했습니다. 시험은 실행하지 않았습니다.