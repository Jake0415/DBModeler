치명 0 · 높음 2 · 중간 1 · 낮음 0

막는 실패 2건 · outcome `failed`

- **TP2602s-01 안 고침.** API와 worker가 `dict` 문서의 같은 이름·종류 추가 항목을 확인합니다. 잘못된 연결의 신청 422·승인 409 단언도 추가됐습니다. 항목 이름 정규화와 반려 상태 확인에 결함이 남았습니다.
- **TP2602s-02 고침.** `exReason.trim()`에 내용이 있을 때만 `X-EX`를 부여합니다. 사유 누락·빈 문자열·공백을 각각 단언합니다.
- **TP2602s-03 고침.** API와 worker가 같은 규칙으로 용어를 조회합니다. 공통 판정은 같은 이름의 활성 용어와 지정된 `term` ID를 확인하며, 삭제된 용어는 `T-GONE`으로 차단합니다.
- **TP2602s-04 안 고침.** 변환기는 중복 ID의 문서 표시를 제외합니다. 최종 신청·승인 검증에서는 다른 엔터티의 이름 판정이 표준 차단을 덮을 수 있고, 기존 본문의 `extra`를 병합하면 같은 ID의 표시도 다시 들어옵니다.
- **TP2602s-05 고침.** `JUDGE_RULES_VER = 2`로 올렸고, 판 1 `fresh` 머리에서 전체 재구축 후 판 2 `fresh` 머리와 갱신된 속성 행을 확인하는 DB 단언을 추가했습니다.

**[TP2602s-R1-01] 높음 · [model-check.ctx.ts:107](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/apps/api/src/model-versions/model-check.ctx.ts:107)**  
문제 — 연결 항목은 `after.name`을 우선하지만 반려 여부는 원래 `i.name`으로 확인합니다. 두 이름이 다르면 반려된 항목이 `T-WAIT` 또는 `T-DONE`으로 인정됩니다. `btrim()`은 기존 변환의 `trim()`과 달리 탭을 남겨, 탭으로 둘러싸인 `after.name`이 있는 유효한 완료 신청도 일반 판정으로 떨어집니다.  
근거 — D-057의 TP2602s-01 수정 기준과 설계 §13.3. worker에도 같은 조회가 있습니다.  
제안 — 기존 항목 변환과 동일하게 이름을 정규화하고, 종류·이름이 일치한 항목의 상태를 직접 확인합니다.

**[TP2602s-R1-02] 높음 · [std-marks.ts:108](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/model-doc/src/std-marks.ts:108)**  
문제 — 같은 ID를 가진 앞쪽 미등록 속성과 뒤쪽 `등록일시` 속성에서, 뒤쪽 속성에 반려된 신청의 `req` 표시가 있으면 수정 전에는 `T-ENDED`로 앞쪽 속성도 차단됐습니다. 수정 후에는 표시를 제거하면서 뒤쪽 속성이 `X-NA-RULE`이 되고, 이 판정이 앞쪽 속성의 `W-UNREG`를 덮어 `attrStd` 차단이 사라집니다.  
근거 — T-P2-602s 재리뷰 지시의 TP2602s-04 차단 보존 기준. [stdJudgeMap의 덮어쓰기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/std-judge.ts:174)와 [modelCheck의 조회](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/model-check.ts:113).  
제안 — 중복 ID에서도 각 엔터티의 속성 판정을 해당 속성에 적용하고, 신청 422·승인 409를 단언합니다.

**[TP2602s-R1-03] 중간 · 후속 · [std-marks.ts:107](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/model-doc/src/std-marks.ts:107)**  
문제 — 표준 표시가 없어도 중복 ID의 `defaultValue`가 `DdlExtra`에서 빠집니다. 변환 결과를 `ddl()`에 넘기면 기존 `DEFAULT` 절이 사라집니다. 현재 API DDL 경로는 본문의 `extra`를 직접 읽습니다.  
근거 — `toDdlExtra`의 기본값 변환 계약과 [DDL 컬럼 정의](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/ddl.ts:433).  
제안 — 중복 ID의 표준 표시를 제외하는 변경에서 기본값 변환 동작을 보존합니다.

`09532f6...d7e87d4` 정적 검토에서 정규화 해시 경로와 표준 표시가 없는 속성의 일반 판정 분기는 그대로였습니다. `git diff --check`는 통과했습니다. 테스트는 실행하지 않았습니다.