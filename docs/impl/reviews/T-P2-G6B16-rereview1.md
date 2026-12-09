치명 0 · 높음 10 · 중간 0 · 낮음 0

T-P2-G6B16 재리뷰 1 결과 `failed`. `9bfdcef...5a15c0f`를 정적으로 검토했습니다. 이전 지적 14건 중 5건이 고쳐졌고 9건이 남았습니다. 이번 수정에서 회귀 1건을 확인했습니다.

| 이전 지적 | 판정 및 근거 |
|---|---|
| TPG6B16-R1-01 | **안 고쳐짐.** 직렬 묶음은 제거됐지만 SC-38과 OUT-R04가 같은 확정 영역을 씁니다. OUT-R04가 작업 ID를 확인하지 않고 첫 행을 받으므로 새 작업이 끝나기 전에 SC-38의 전체 범위 파일을 받을 수 있습니다. [확정 영역](e2e/behaviors/req-g6b16-c.spec.ts#L189) · [다운로드](e2e/behaviors/req-g6b16-c.spec.ts#L366) |
| TPG6B16-R1-02 | **고쳐짐.** PN-12의 P2 칩과 MD-01의 단어 신청을 별도 시험으로 분리했습니다. [A:143](e2e/behaviors/req-g6b16-a.spec.ts#L143) |
| TPG6B16-R1-03 | **고쳐짐.** 등록 단어 `고객`과 `층`을 입력해 1음절 의심 배지와 빈 약어 칸을 단언합니다. [A:247](e2e/behaviors/req-g6b16-a.spec.ts#L247) |
| TPG6B16-R1-04 | **고쳐짐.** 메뉴에서 고유 이름으로 저장하고 새 화면에서 해당 항목을 열어 검색어와 종류가 복원되는지 확인합니다. [A:493](e2e/behaviors/req-g6b16-a.spec.ts#L493) |
| TPG6B16-R1-05 | **안 고쳐짐.** PN-21과 MD-23 모두 전후 값 단언을 추가했습니다. PN-21 검사 탭은 기준 문구와 열 제목만 확인해 해당 항목의 검사 결과가 비어도 통과합니다. [A:582](e2e/behaviors/req-g6b16-a.spec.ts#L582) · [목업:478](docs/ux/mockups/approvals.html#L478) |
| TPG6B16-R1-06 | **고쳐짐.** 빈 보기에 기존 엔터티를 놓고 이름을 바꾼 뒤 전체 보기에서도 같은 이름을 확인합니다. [B:326](e2e/behaviors/req-g6b16-b.spec.ts#L326) |
| TPG6B16-R1-07 | **안 고쳐짐.** PN-31G에서 이름 바꾸기 결과를 확인하지만 비대상 상태와 사유는 토스트만 봅니다. 바꿀 항목 없이 적용하는 경로도 빠져 있습니다. [B:391](e2e/behaviors/req-g6b16-b.spec.ts#L391) · [BH-model-381~383](docs/impl/trace/behaviors/model.json#L5307) |
| TPG6B16-R1-08 | **안 고쳐짐.** 새 관계의 FK 행과 부모·컬럼은 확인하지만 FK 이름을 부분 문자열로 찾습니다. 순번이 `FK10`이어도 `FK1` 기대를 통과합니다. 제약 이름 셀을 정확히 비교해야 합니다. [B:225](e2e/behaviors/req-g6b16-b.spec.ts#L225) · [B:301](e2e/behaviors/req-g6b16-b.spec.ts#L301) |
| TPG6B16-R1-09 | **안 고쳐짐.** 선택 행의 기대 물리명 `CUST_NO`가 입력값과 같고, 미선택 행은 상태만 비교합니다. `before_bulk`는 적용 직전 시점이므로 반영된 모델 상태를 확인해야 합니다. [C:68](e2e/behaviors/req-g6b16-c.spec.ts#L68) · [C:221](e2e/behaviors/req-g6b16-c.spec.ts#L221) |
| TPG6B16-R1-10 | **안 고쳐짐.** R-14 감사 행을 조회하지만 보안 컬럼 수를 검증하지 않습니다. R-20 `area.info`도 이름과 설명만 바꾸며 담당자 변경을 검증하지 않습니다. [C:315](e2e/behaviors/req-g6b16-c.spec.ts#L315) · [C:537](e2e/behaviors/req-g6b16-c.spec.ts#L537) · [권한 합의](docs/ux/review/resolution-rbac-r2.md#L43) |
| TPG6B16-R1-11 | **안 고쳐짐.** ST-R08에 50%와 미준수 2건 단언을 추가했지만 바로가기의 문구만 확인합니다. 클릭해 위반 엔터티로 이동하는지 확인해야 합니다. [C:247](e2e/behaviors/req-g6b16-c.spec.ts#L247) · [목업:2186](docs/ux/mockups/model.html#L2186) |
| TPG6B16-R1-12 | **고쳐짐.** MD-54의 세 사례를 별도 영역에 준비하고 각 영역의 사유 코드를 정확히 비교합니다. [C:487](e2e/behaviors/req-g6b16-c.spec.ts#L487) |
| TPG6B16-R1-13 | **안 고쳐짐.** DDL·엑셀 가져오기에서 시스템 경로 문구만 확인합니다. 경로가 맞아도 실제 기본 영역이 비어 있거나 다른 영역이면 통과합니다. [C:619](e2e/behaviors/req-g6b16-c.spec.ts#L619) · [R-18](docs/ux/29-rbac-r2.md#L60) |
| TPG6B16-R1-14 | **안 고쳐짐.** MD-40은 신규 시스템의 기준을 재조회합니다. MD-41은 사전 이름과 메일만 재조회하고, 최종 승인 사용 여부와 결재선 템플릿은 저장 전 표시만 확인합니다. [C:644](e2e/behaviors/req-g6b16-c.spec.ts#L644) · [A:641](e2e/behaviors/req-g6b16-a.spec.ts#L641) |

**TPG6B16-R1-15 · 높음(회귀)** — MD-52와 ST-R08의 새 부분 선택 경로는 기본 선택된 행을 해제하지 않습니다. 사전에 있는 세 행이 기본 체크된 상태에서 한 행에 `check()`를 호출해도 세 행이 남으므로, 정상 동작에서도 `1건 선택` 단언이 실패합니다. 기존 선택을 해제한 뒤 대상 행만 체크해야 합니다. [시험:112](e2e/behaviors/req-g6b16-c.spec.ts#L112) · [목업:288](docs/ux/mockups/standardize.html#L288)

변경 범위는 지정된 시험 파일 3개입니다. 시험 데이터 준비에 새 DB 직접 쓰기나 `skip`·`fixme` 추가는 없었습니다. `git diff --check`는 종료 코드 0이었고 Playwright는 실행하지 않았습니다.