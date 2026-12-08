치명 1 · 높음 3 · 중간 1 · 낮음 0

**결과 `failed`** · T-P2-503b 재리뷰 1 · `e56dd96...f1bb7dd` · 막는 지적 4건

- **TP2503b-01 안 고침 · 치명** — 서비스에 도달하는 네 경로는 결재 열람을 검사합니다. 적용의 공용 멱등 재생은 영역 권한만 검사하고 서비스 호출 전에 저장된 `200`을 반환하므로, 결재선 밖 계정에 요구되는 `404`가 보장되지 않습니다. 재생 전 검사에 버전 열람 판정을 포함하고, 편집 중 성공 응답을 저장한 뒤 결재 상태로 전환한 사례를 시험해야 합니다. 근거는 수정 1 지시서 01과 설계 §13.2입니다. [std-align.controller.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.controller.ts:67) · [idempotency.interceptor.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/common/idempotency.interceptor.ts:175)
- **TP2503b-02 안 고침 · 높음** — 재시도 전에 늦은 커밋이 끝난 경우는 지문을 대조합니다. 첫 커밋이 재시도의 사전 조회 이후에 보이면, RPC 결과 불명 분기에서는 `requestKey`로 찾은 커밋의 `fp`를 비교하지 않고 성공 처리합니다. 다른 본문에도 `200`이 반환될 수 있습니다. 복구 시점에도 감사 지문을 대조하고, 사전 조회 직후 커밋되는 사례를 시험해야 합니다. 근거는 수정 1 지시서 02와 §503b 4항입니다. [std-align.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:234)
- **TP2503b-03 안 고침 · 높음** — 목록이 원본 표시를 전달하고 엔터티는 `reqDoc`을 확인합니다. 속성은 여전히 `s === 'req'`만으로 연결을 간주합니다. 문서에 `s: 'req'`가 저장됐지만 `reqDoc`이 없는 `T-WAIT` 속성에는 `wait_term`이 빠집니다. 수정 1 지시서 03에 따라 속성도 실제 `reqDoc`을 기준으로 확인해야 합니다. [std-align-calc.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align-calc.ts:304) · [std-align.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/packages/rules/src/std-align.ts:68)
- **TP2503b-04 안 고침 · 높음** — 미리보기와 적용 모두 진행 단계·문서 종류·신청 항목을 조회합니다. 엔터티도 `proposal.name`으로 문서를 검증하지만 적용에서는 엔터티 이름이 유지됩니다. 그 결과 실제 엔터티와 이름이 다른 신청 문서를 연결할 수 있습니다. 엔터티는 유지되는 이름으로 검증해 불일치 시 `no_doc`을 반환해야 합니다. 근거는 수정 1 지시서 04와 D-057 ①입니다. [context.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/context.ts:112) · [std-align.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/packages/rules/src/std-align.ts:120)
- **TP2503b-05 고침 확인** — 원본 스냅샷의 속성 순서를 페이지 자르기 전에 적용합니다. ID 순서와 모델 순서를 다르게 구성한 페이지 경계 단언이 있습니다. [std-align.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:145)
- **TP2503b-06 고침 확인** — 목록과 이름 판정에서 영역 관례를 우선하며 분류어 표의 도메인 이름을 현재 사전 ID로 조회합니다. 두 추정 경로의 단언이 있습니다. [std-align-calc.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align-calc.ts:91)

**Followups 후보**

**[TP2503b-R1-01] 중간 · [std-align.service.ts:207](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:207)**  
문제: 늦은 커밋을 성공으로 복구하는 경로가 `pg_notify`를 건너뛰어 판정 투영 갱신이 다음 주기 스캔까지 밀릴 수 있습니다.  
근거: §503b 4항은 적용 종료 시 `neodb_judge_wake`를 요구합니다.  
제안: 늦은 커밋 복구 경로에도 판정 갱신 알림을 적용하고 통합 시험에서 확인합니다.

지정 범위의 정적 리뷰만 수행했으며 시험은 실행하지 않았습니다.