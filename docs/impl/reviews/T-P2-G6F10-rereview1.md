치명 0 · 높음 3 · 중간 2 · 낮음 0

**T-P2-G6F10 재리뷰 1 · `ab595ef2` · outcome `failed`**

- **01 고쳐짐.** 중복 응답은 사전 검사, 고정 기록, 커밋, 고유 제약 충돌, collab 재판정 모두 결재 상세와 같은 `canUserSeeDoc` 판정을 거칩니다. 비열람 계정에는 메시지와 상세에서 번호를 생략합니다. [model-versions.service.ts](apps/api/src/model-versions/model-versions.service.ts#L59)
- **02 안 고쳐짐.** `model.edit`와 담당 시스템 판정, 중복 클릭 차단, `Idempotency-Key`, 403·`not_confirmed`·네트워크 알림은 확인했습니다. 버튼 활성화와 실제 버전 이동에서 아래 세 회귀가 남았습니다. [confirmRules.ts](apps/web/src/pages/model-confirm/confirmRules.ts#L195) · [ConfirmButton.tsx](apps/web/src/pages/model-confirm/ConfirmButton.tsx#L55)
- **03 고쳐짐.** `not_edit` 거부 후 버전을 다시 읽고, 편집 상태가 아니며 진행 중 문서가 있을 때 중복 응답으로 바꿉니다. 나머지 거부는 기존 변환을 따릅니다. 같은 버전에 대한 두 요청은 커밋의 행 잠금과 상태 재검사로 둘 다 201이 될 수 없습니다. [model-versions.service.ts](apps/api/src/model-versions/model-versions.service.ts#L409) · [커밋 상태 재검사](apps/api/src/model-versions/model-versions.service.ts#L469) · [submit-flow.ts](apps/api/src/model-versions/submit-flow.ts#L66)

**TPG6F10-R1-01 · 높음(회귀) · 결재 완료를 받은 탭에서 작업 시작이 막힘**  
편집 중 열어 둔 탭은 결재 상태 알림을 받으면 기존 버전의 세션 잠금을 유지합니다. 새 버튼이 이 잠금을 그대로 적용해, 최신 상태가 확정으로 바뀌어도 클릭이 막힙니다. D-070 1번에 맞춰 기존 버전의 편집 잠금과 다음 버전 시작 권한을 구분해야 합니다. [버튼 판정](apps/web/src/pages/model-confirm/confirmRules.ts#L199) · [세션 잠금](apps/web/src/pages/model/collab/session.ts#L657) · [D-070](docs/impl/decisions/D-070-p2-g6b01-model-spec.md#L7)

**TPG6F10-R1-02 · 높음(회귀) · 201·200 뒤에도 이전 버전의 세션을 엶**  
성공 처리에서 버전 목록만 갱신합니다. 같은 영역으로 이동해도 화면은 `areasGet` 캐시의 `area.version.ver`로 공동 편집 세션을 열기 때문에, 이전 확정 버전이 캐시에 남으면 새 버전으로 전환되지 않습니다. 이동 전에 해당 영역의 버전 정보를 갱신하고, BH-model-061 시험에서 URL과 함께 실제로 열린 세션 버전을 확인해야 합니다. [성공 처리](apps/web/src/pages/model-confirm/ConfirmButton.tsx#L64) · [영역 조회](apps/web/src/pages/ddl/AreaHead.tsx#L17) · [세션 열기](apps/web/src/pages/model/ModelPage.tsx#L179)

**TPG6F10-R1-03 · 높음(회귀) · 409 `stale`에서 최신 버전 이동이 빠짐**  
다른 탭에서 더 새 버전이 확정되면 API가 `stale`과 최신 버전을 돌려줍니다. 화면은 이를 `not_confirmed`와 같은 실패로 처리해 기존 사본 주소에 남습니다. `stale`이면 최신 버전을 열도록 분기해야 합니다. [오류 처리](apps/web/src/pages/model-confirm/confirmRules.ts#L410) · [API 계약](apps/api/src/model-versions/model-versions-contract.ts#L1009) · [목업 이동](docs/ux/mockups/model.html#L2863)

**함께 할 것** — BH-model-535는 같은 검사 항목에서 네 묶음과 합계를 세므로 파서의 합계 조건을 충족합니다. BH-system-076은 목록·한 건·만들기·고치기가 공통 경로를 쓰며 `canUserSeeDoc`을 통과한 진행 중 문서만 노출합니다. BH-system-014는 만들기 201에만 활성 계정의 시스템별 `model.edit` 판정 결과를 싣습니다. BH-ddl-027은 사본 스키마를 본문에 적용하며, `null`인 옛 사본은 현재 스키마를 사용합니다. [검사 집계](apps/api/src/model-versions/model-check.ctx.ts#L147) · [영역 응답](apps/api/src/model-versions/area-work.sql.ts#L110) · [편집자 판정](apps/api/src/catalog/catalog.service.ts#L91) · [사본 기준](apps/api/src/outputs/basis.ts#L155)

- **TPG6F10-R1-04 · 중간 · 참고.** 사본은 사전 검사에서 읽은 스키마를 저장합니다. collab 고정과 검증 사이에 시스템 스키마 변경이 커밋되면 사본 저장 시점의 이름과 달라질 수 있습니다. [사전 검사](apps/api/src/model-versions/model-versions.service.ts#L364) · [사본 저장](apps/api/src/model-versions/model-versions.service.ts#L494)
- **TPG6F10-R1-05 · 중간 · 참고.** DDL 파일명에도 사본 스키마를 쓰는 편이 목업과 맞습니다. 목업은 SQL 본문과 다운로드 파일명에 같은 `SCH`를 쓰고, 구현은 파일명에 현재 시스템 스키마를 씁니다. [파일명 구현](apps/api/src/outputs/outputs.service.ts#L150) · [목업 파일명](docs/ux/mockups/ddl.html#L334)

정적 재리뷰와 `git diff --check ab595ef2^ ab595ef2`를 수행했습니다. 종료 코드는 0이었으며 테스트는 실행하지 않았습니다.