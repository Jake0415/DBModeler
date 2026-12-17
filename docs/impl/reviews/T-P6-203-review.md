# T-P6-203 리뷰

## 리뷰 1(gpt-6.2-sol medium, main...f00ac6ac) — 높음 1 → 수정 1

치명 0 · 높음 1 · 중간 5 · 낮음 0

T-P6-203 리뷰 1에서 `main...f00ac6ac`를 검토했습니다. 긴 DDL 논리명에서 분해 색인이 API의 CPU와 메모리 사용량을 크게 늘릴 수 있어 수정이 필요합니다.

- **[TP6203-01] 높음 · [decompose-index.ts:54](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/common/decompose-index.ts:54)**  
  F-1728/F-749 색인은 길이 `n`인 이름의 부분 문자열을 `n(n+1)/2`번 생성해 `Set`에 넣습니다. DDL 역검사는 컬럼 `COMMENT` 전체를 논리명으로 사용하므로, 허용된 파일 크기 안에서도 긴 논리명 하나가 API 이벤트 루프를 오래 점유하고 메모리를 크게 늘릴 수 있습니다. T-P6-203 지시서의 성능 개선과 결과 보존 기준에 어긋납니다. 등록된 단어 길이만 탐색하거나 긴 입력에서 기존 분해 함수로 돌아가고, DDL 역검사 경로에서 긴 논리명의 판정 동등성을 확인하세요.

- **[TP6203-02] 중간 · [approvals.service.ts:633](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/approvals/approvals.service.ts:633)**  
  F-381 변경으로 사전 신청은 실행자 행을 `FOR SHARE`로 잡은 채 채번 잠금을 기다립니다. 모델 확정 신청은 반대 순서로 잠그며, IAM 역할·세션 회수는 사전 신청의 채번 대기만큼 지연될 수 있습니다. 같은 바구니의 직렬화와 409 판정, 공유 채번 잠금은 코드에서 확인했습니다. 세 경로의 교착 여부는 실행으로 확인하지 못했습니다. 채번 대기와 실행자 잠금의 순서를 통일하고, 사전 신청·모델 확정 신청·IAM 회수가 겹쳐도 완료되며 채번이 중복되지 않는지 통합 시험으로 확인하세요.

- **[TP6203-03] 중간 · [p6-203-read-perf.test.ts:101](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/test/integration/p6-203-read-perf.test.ts:101)**  
  F-357 시험은 DA가 처리할 수 있는 문서 250건과 처리할 문서가 없는 계정을 따로 확인합니다. 처리 가능 문서가 드물어 내부 조각을 넘겨야 하는 경우와 동일 시각의 문서가 조각·페이지 경계에 걸리는 경우가 빠졌습니다. 위임과 감리 범위로 포함·제외되는 문서를 섞어 문서 ID 순서, 중복·누락, 마지막 `nextCursor`를 검증하세요.

- **[TP6203-04] 중간 · [context.ts:173](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/std-align/context.ts:173)**  
  F-749 ②는 사전과 열린 신청 조회를 줄였지만, `sub`가 모델 전체의 `extra`를 유지해 `judgeDictNames`가 관계없는 행의 `reqDoc`까지 수집합니다. 연결 후보 한 건을 확인할 때도 다른 행에 연결된 문서와 항목을 읽습니다. 판정 대상 행에서 필요한 문서 ID만 수집하고, 연결의 진행·완료·반려 판정이 유지되는지 확인하세요.

- **[TP6203-05] 중간 · [json-gzip.ts:12](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/common/json-gzip.ts:12)**  
  `Accept-Encoding: gzip;q=0, *;q=1`에도 gzip을 보냅니다. Fastify 응답에서 확인했습니다. 렌더 입력은 일회 토큰을 먼저 소비하므로, 응답을 읽지 못한 호출자가 같은 토큰으로 재시도하면 409를 받습니다. 명시된 gzip 값을 와일드카드보다 우선하고, 이 헤더 조합을 회귀 시험에 넣으세요. [RFC 9110 §12.5.3](https://www.rfc-editor.org/rfc/rfc9110.html#section-12.5.3)

- **[TP6203-06] 중간 · [json-gzip.ts:27](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/common/json-gzip.ts:27)**  
  F-1036의 64KiB 기준은 압축 시작점입니다. 응답 크기 상한은 여전히 없고, API는 전체 JSON을 직렬화해 압축하며 브라우저는 전체 본문을 해제해 파싱합니다. 압축된 요청을 받는 경로는 추가되지 않았습니다. 압축 전 응답 크기 상한과 초과 시 처리 방식을 정하고, 실제 렌더 경로에서 대형 모델의 gzip 응답이 처리되는지 검증하세요.

F-607의 도메인 추정은 동률에서 기존 순서를 보존합니다. F-731의 묶음 조회는 버전 열람 필터와 상태별 집계를 유지하며, 기존 통합 시험에 범위 밖 사용처 제외와 실제 영향 건수 단언이 있습니다. F-361의 건수와 페이지는 동일한 읽기 전용 `REPEATABLE READ` 트랜잭션에서 조회됩니다.

`git diff --check`를 통과했습니다. 분해 비교 7건은 기존 결과와 일치했고, Fastify에서 작은 응답·헤더 미지정·gzip 응답을 확인했습니다. DB 통합 시험과 Chromium 렌더링은 재실행하지 않았습니다.
- 조정자 판정: TP6203-01 높음 → 수정 1. 02 ~ 06 중간 → followups F-1743 ~ F-1747.

## 재리뷰 1(gpt-6.2-sol medium, f00ac6ac...0d08771e) — 통과(중간 1)

치명 0 · 높음 0 · 중간 1 · 낮음 0

**TP6203-01 재리뷰** (`f00ac6ac...0d08771e`)  
부분 문자열 생성은 이름 길이 `n`과 사전·결재 중 단어의 서로 다른 길이 수 `k`에 대해 최대 `n × k + 1`회로 줄었습니다. 두 입력에서 단어 길이 집합이 비거나 바뀌는 경우를 포함해 35개 비교에서 분해 결과가 기존 `decomposeName`과 일치했습니다.

**[TP6203-RR1-01] 중간 · 후속 · [decompose-index.test.ts:76](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/test/common/decompose-index.test.ts:76)**  
문제는 새 동등성 시험이 운영 코드의 `stdMarkOf`를 직접 호출하는 데 그쳐, 긴 DDL `COMMENT`가 `ddlReverseCheck`에서 논리명으로 전달되고 역검사 결과에 반영되는 구간을 다루지 않는다는 점입니다.  
고칠 방향은 긴 `COMMENT`가 있는 DDL을 파싱한 뒤, `stdMarkOf`를 연결한 역검사 결과를 `decomposeName` 기준 결과와 비교하는 것입니다.

관련 단위시험 17개가 통과했습니다. 별도 검증에서도 긴 DDL `COMMENT` 2건의 역검사 결과가 기준과 일치했습니다. DB 통합시험은 이번 재리뷰에서 재실행하지 않았습니다.
- 조정자 판정: 통과 → 병합. RR1-01 중간 → F-1753.
