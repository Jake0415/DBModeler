치명 0 · 높음 2 · 중간 2 · 낮음 0

**결과 `failed`** · T-P2-G6F20 커밋 `01ae2853`의 1~8번

**[TPG6F20-01] 높음 · `catalog.openapi.json:857`**  
**문제** 후보 API 설명은 없는 영역과 열람 범위 밖 영역을 모두 404로 적습니다. 기존 영역 API는 담당 시스템 범위 계정에 대해 두 경우 모두 `403 FORBIDDEN_SCOPE`를 반환합니다. `area.info`의 Admin 전체 범위 예외도 후보 API 설명에서 빠졌습니다.  
**근거** `area.info`는 수정 모달과 같은 권한입니다. 대상 판정은 `PERMS`의 `adminAll`과 `lookupDenyCode`를 따릅니다. [후보 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/packages/api-client/contract/fragments/catalog.openapi.json:857) · [기존 영역 조회 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/packages/api-client/contract/fragments/catalog.openapi.json:639) · [권한표](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/packages/rules/src/perms.ts:39)  
**제안** `area.info`를 유지하고, 대상별 403·404 조건과 Admin 예외를 기존 판정에 맞춰 명시합니다.

**[TPG6F20-02] 높음 · `model-versions.openapi.json:1759`**  
**문제** 계약은 확정본의 `docId`가 열람 가능한 연결 문서 중 최신 것이라고 설명합니다. `main`은 확정을 만든 완료 문서를 하나로 특정하면 결재 문서 열람권과 관계없이 그 ID를 반환합니다. 새 설명대로 DDL에서 `approvalsGet` 확인을 제거하면 열람할 수 없는 결재 문서 번호가 표시될 수 있습니다.  
**근거** D-063은 확정본 식별에 완료 문서 ID를 사용하도록 정했고, F-741은 DDL 문서 번호를 위한 서버 열람 필터를 후속 변경으로 잡았습니다. [버전 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/packages/api-client/contract/fragments/model-versions.openapi.json:1759) · [서버 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/apps/api/src/model-versions/visible-doc.ts:55) · [D-063](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/docs/impl/decisions/D-063-p2-604f-confirmed-snap-docid.md:7) · [DDL 열람 확인](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/apps/web/src/pages/ddl/DdlPage.tsx:177)  
**제안** 현재 반환 규칙과 F-741에서 도입할 규칙을 계약에 명시합니다. 기존 DDL 열람 확인 제거는 서버 필터 도입과 함께 처리합니다.

**[TPG6F20-03] 중간 · `std-align.openapi.json:2228`**  
**문제** 이미 신청에 연결된 행까지 `doc`을 반환하도록 설명을 넓혔지만, 마지막 문장은 모든 `doc`을 미리보기·적용의 `pick.docId`로 전달하는 것으로 읽힙니다. 실제 화면은 `wait_term`에만 전달합니다.  
**제안** `pick.docId` 안내를 `wait_term`에 한정하고, 기존 연결의 `doc`은 표시용임을 적습니다. [행 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/packages/api-client/contract/fragments/std-align.openapi.json:2228) · [요청 생성](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/apps/web/src/pages/standardize/pin.ts:55)

**[TPG6F20-04] 중간 · `model-versions.openapi.json:1971`**  
**문제** `was`의 키와 타입은 현재 값 칸과 일치합니다. 다만 목업 589줄의 엔터티 설명 변경은 이 계약으로 표현할 수 없습니다. 행의 `desc`는 속성 설명이며, 행 자체도 속성 단위로 생성됩니다.  
**제안** 589줄 인용이 지원하는 범위를 엔터티명·테이블명으로 명시하고, 엔터티 설명의 전 값은 후속 계약 항목으로 남깁니다. [비교 목업](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/docs/ux/mockups/approvals.html:589) · [행 생성](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f20/apps/api/src/model-versions/snapshot-items.ts:44)

그 밖에 파서의 묶음 제거와 기본 필드 오류 처리, 옛 요청·응답 호환 단언, 후보 자격·500명 상한, `was`의 `allOf`·`minProperties`를 정적으로 확인했습니다. 변경 스키마 6개는 조각·API 사본·내보낸 OpenAPI가 일치했습니다. 후보 operation과 전용 스키마는 `PENDING_OPS` 처리에 맞게 내보낸 문서에서 빠져 있습니다. `git diff --check`를 통과했습니다. 생성 타입은 정적으로 대조했으며, 생성기와 테스트는 실행하지 않았습니다.