# T-P6-G7A2 리뷰

## 리뷰 1(gpt-6.2-sol medium, 2026-12-19) — 커밋 6fa108e0 ~ 5ed024a1

치명 0 · 높음 5 · 중간 3 · 낮음 0

**[TP6G7A2-01] 높음 · [StandardizePage.tsx:789](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/web/src/pages/standardize/StandardizePage.tsx:789)**  
표준 맞춤 화면에서 같은 속성 ID를 가진 두 엔터티 중 하나를 선택해도, `rowsById`에 마지막으로 들어간 행의 `entityId`가 요청에 실립니다. 서버는 그 `entityId`를 정확히 따르므로 사용자가 고르지 않은 엔터티의 속성이 바뀔 수 있습니다. F-1212 사양에 맞춰 선택·처리 입력·고정 행·미리보기·재검토를 `(kind, entityId, itemId)`로 연결하고, 한 행만 선택했을 때 그 엔터티만 요청에 들어가는 웹 시험을 추가해야 합니다.

**[TP6G7A2-02] 높음 · [term-wizard/port.ts:22](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/web/src/pages/term-wizard/port.ts:22)**  
용어 자동분석은 요청에 `entityId`를 보내지만, 미리보기와 재검토를 `kind:itemId`로 합칩니다. 같은 ID의 두 속성 중 하나가 다른 행의 미리보기 값과 `was`를 사용하고, 한쪽의 재검토 결과가 양쪽에 표시될 수 있습니다. F-1212 사양에 맞춰 미리보기·반영·재검토의 조회 키에 `entityId`를 포함하고, 두 행의 `was`와 재검토 결과가 서로 다른 사례를 검증해야 합니다.

**[TP6G7A2-03] 높음 · [packages/rules/src/std-align.ts:85](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/packages/rules/src/std-align.ts:85)**  
API는 `(entityId, itemId)`로 속성을 찾은 뒤에도 표준 표시를 `extra.attrs[itemId]`로 읽습니다. 모델 변환은 중복 ID의 표준 표시를 생략하므로, 실제 용어·신청 문서·예외 상태가 있는 행도 미리보기 `was`에는 `null`로 들어갈 수 있습니다. 공동편집 서비스는 해당 엔터티에서 실제 값을 읽으므로, 편집이 없었어도 `changed`로 남겨 적용을 건너뜁니다. F-1212 사양에 맞춰 API 판정과 비교에 엔터티별 표준 표시를 전달하고, 중복 ID의 두 속성에 서로 다른 표준 값이 저장된 통합 시험을 추가해야 합니다.

**[TP6G7A2-04] 높음 · [std-align.service.ts:445](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/std-align/std-align.service.ts:445)**  
공동편집 서비스가 같은 ID의 속성 두 개 중 하나만 보류하면, API는 보낸 두 엔터티 모두를 재검토로 반환합니다. 실제로 적용한 행까지 재검토에 표시되어 `applied`와 `review`가 서로 다른 결과를 전달합니다. 감사 기록에서 복구할 때는 현재 작업본에서 엔터티를 다시 추정하므로 같은 멱등 키의 재응답도 달라질 수 있습니다. F-1212 사양에 맞춰 공동편집 서비스가 보류를 결정할 때 `entityId`를 기록하고, 최초 응답과 재응답에서 그 값을 사용해야 합니다.

**[TP6G7A2-05] 높음 · [std-align.service.ts:321](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/std-align/std-align.service.ts:321)**  
`entityId`를 생략한 옛 요청은 적용 시점의 작업본에서 대상을 다시 정합니다. 미리보기 당시 A에만 있던 속성이 삭제되고 적용 전에 B에 같은 ID와 같은 비교 값을 가진 속성이 생기면, 유일성 검사와 `was` 비교를 모두 통과해 B가 변경됩니다. F-1212의 대상 식별과 미리보기 기준값 보호를 함께 충족하려면, 옛 요청의 속성 소유자를 미리보기 순번의 작업본에서 확인하고 적용 시점에도 같은 엔터티인지 검증해야 합니다.

**[TP6G7A2-06] 중간 · [std-align.service.ts:498](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/std-align/std-align.service.ts:498)**  
배포 전에 기록된 `apiReview`를 재생하면 `entityId`가 빠진 행이 그대로 반환됩니다. 요청의 멱등 지문은 호환되지만, 재응답은 `entityId`를 필수로 선언한 새 계약을 위반합니다. 옛 감사 기록을 읽을 때 확인 가능한 과거 엔터티 ID를 복원하고, 확인할 수 없으면 계약에 정의된 빈 문자열을 채워야 합니다.

**[TP6G7A2-07] 중간 · [infra/nginx/nginx.conf:339](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/infra/nginx/nginx.conf:339)**  
운영 인쇄 문서의 응답 헤더는 `strict-origin-when-cross-origin`입니다. `no-referrer` 메타는 React가 실행된 뒤 들어가므로 초기 스크립트와 스타일 요청에는 늦습니다. fragment 토큰은 이 요청의 Referer에서 제외되지만, E2E도 초기 요청에서 토큰 문자열이 없는지만 검사하므로 응답 정책의 공백을 검출하지 못합니다. 인쇄 문서의 첫 응답에 `Referrer-Policy: no-referrer`를 설정하고, 응답 헤더와 초기 리소스 요청의 Referer를 함께 검증해야 합니다.

**[TP6G7A2-08] 중간 · [erd-render.ts:93](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/worker/src/outputs/erd-render.ts:93)**  
Playwright의 `page.goto`가 실패하면 예외의 호출 로그에 fragment를 포함한 전체 이동 URL이 들어갑니다. [table-def.ts:376](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/worker/src/outputs/table-def.ts:376)에서 예외 메시지를 그대로 기록하므로 worker 경고 로그에 토큰이 남을 수 있습니다. 보고된 80% 미만 커버리지에서 보강할 경로입니다. 이동 실패를 토큰이 없는 오류로 변환하고, 실패 로그에 토큰이 없는지 검증해야 합니다.

지정된 네 커밋을 정적으로 검토했습니다. render-input은 쿼리 `rt`를 검증·소비 전에 거절하며, 서명·만료·nonce 소비와 표준 맞춤의 가드·서비스 권한 재검사는 유지됩니다. 새 필드와 헤더는 커밋된 OpenAPI 및 생성 타입에서 확인했습니다. `git diff --check`는 통과했습니다. 읽기 전용 리뷰에서 통합·E2E 시험과 생성 명령은 재실행하지 않았습니다.

치명 0 · 높음 5 · 중간 3 · 낮음 0
- 조정자 판정: 막는 실패 = 01 ~ 05(높음 — 중복 속성 id에서 엔터티가 섞이는 F-1212 핵심 경로) → 수정 1(opus medium). 06 ~ 08 → F-1957 ~ F-1959(중간).

## 재리뷰 1(gpt-6.2-sol medium, 2026-12-19) — 수정 1 커밋 2e1f80dd · 6861332e

치명 0 · 높음 1 · 중간 2 · 낮음 0

**[TP6G7A2-RR1-01] 높음 · [std-align-calc.ts:259](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/std-align/std-align-calc.ts:259)**  
**문제** — 공동편집이 같은 속성 ID의 두 행을 서로 다른 이유로 보류하면, 재검토 응답에 두 행의 `entityId`는 들어가지만 사유는 첫 행의 것으로 통일됩니다. 예를 들어 API 검토 이후 A의 속성이 삭제되고 B의 속성값이 바뀌면, 공동편집은 `itemId`당 첫 사유만 남깁니다. `mergeReview`가 그 사유를 두 행에 복제하므로 B도 `gone`으로 표시되어 화면에서 변경을 확인할 수 없습니다.  
**근거** — 수정 1 지시서 §4와 F-1212의 행별 재검토 요구. [bulk.ts:179](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/collab/src/batch/kinds/bulk.ts:179)  
**고칠 방법** — 묶음 직전 작업본에서 각 보류 행의 존재 여부를 확인해 `gone`과 `changed`를 행별로 구분하고, 최초 응답과 감사 재생에 같은 판정을 사용합니다. 삭제·변경·정상 적용이 한 묶음에 섞인 경우를 검증합니다.

**[TP6G7A2-RR1-02] 중간 · [std-align.service.ts:468](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/std-align/std-align.service.ts:468)**  
**문제** — 공용 멱등 응답 기록이 없어 감사 기록으로 복구할 때, `counts`는 최신 작업본에서 다시 계산합니다. 후속 편집이 있었다면 같은 키의 응답 본문이 달라질 수 있습니다. 수정 1 통합 시험은 공용 멱등 기록을 유지한 채 `applied`와 `review`만 비교하므로 감사 재생 경로를 검증하지 못합니다.  
**고칠 방법** — 감사 재생에서도 최초 응답의 `counts`를 복구할 수 있게 하고, 공용 멱등 기록을 제거한 뒤 응답 본문 전체를 비교합니다. [std-align.test.ts:1714](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/test/integration/std-align.test.ts:1714)

**[TP6G7A2-RR1-03] 중간 · [std-align.service.ts:323](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/std-align/std-align.service.ts:323)**  
**문제** — `entityId`를 생략하고 `srcSeq`에 `null`이나 현재보다 큰 값을 보내면 최신 작업본에서 소유 엔터티를 찾습니다. 미리보기 당시 A에 있던 속성이 B로 옮겨졌고 비교값이 같으면 B가 적용 대상이 될 수 있습니다.  
**고칠 방법** — `entityId` 없는 속성 적용 요청에서 유효한 작업본 순번을 확인할 수 없으면 다시 미리보기를 요청하도록 응답합니다.

**이전 지적 확인**

- **01 해결** — 선택, 처리 입력, 고정 행, 미리보기, 재검토가 복합 `rowKey`를 사용합니다. 한 행만 고르면 그 엔터티만 요청에 실립니다.
- **02 해결** — 용어 자동분석의 미리보기 `was`와 재검토 조회가 엔터티별로 연결됩니다.
- **03 해결** — `attrsBy`가 겹친 속성 ID의 표준 표시를 엔터티별로 읽어 미리보기와 적용 전 비교에 전달합니다.
- **04 부분 해결** — 한 행만 보류된 경우의 엔터티 식별은 개선됐습니다. 혼합 보류 사유와 감사 재생 검증이 남았습니다.
- **05 정상 미리보기 경로 해결** — 유효한 `srcSeq`의 작업본에서 소유 엔터티를 정하므로 A의 속성이 사라져도 B에 적용하지 않습니다. 순번을 확인할 수 없는 요청은 후속 지적으로 남겼습니다.

표준 맞춤·용어 자동분석·API·rules 시험은 **30개 파일 556건 통과**했습니다. 고유 ID 경로에서 수정 1로 인한 회귀를 발견하지 못했습니다. F-1054 인쇄 관련 파일은 수정 범위에 없었고 웹 인쇄 시험 16건이 통과했습니다. Worker 인쇄 시험 13건은 임시 디렉터리 생성 권한 오류로 실행되지 않았으며, API 통합·E2E는 재실행하지 않았습니다.

치명 0 · 높음 1 · 중간 2 · 낮음 0
- 조정자 판정: 01 · 02 · 03 해결, 05 정상 경로 해결, 04 한 행 보류 해결 → 통과 · 병합. RR1-01(같은 id 두 행이 서로 다른 이유로 함께 보류되면 이유가 첫 행 것으로 통일)은 막지 않음 → F-1960(높음 → 중간) — 두 행 모두 보류(데이터 안 바뀜) · 재검토 표시 이유만 틀림 · 중복 속성 id + 같은 묶음 안 삭제 · 변경이 겹쳐야 남. RR1-02 → F-1961 · RR1-03 → F-1962(중간).
