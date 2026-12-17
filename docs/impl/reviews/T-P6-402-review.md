# T-P6-402 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, dba24018..f17dce1c)

치명 0 · 높음 5 · 중간 6 · 낮음 0

T-P6-402 리뷰 1 · `Jake0415/t-p6-402` · `dba24018..f17dce1c` 13개 파일

### 높음

**[TP6402-01] 높음 · [system-p3cov.spec.ts](e2e/behaviors/system-p3cov.spec.ts:347)**  
**문제** — BH-system-040·043·062의 `T-P6-303 대기`는 해제할 수 있습니다. 303 병합 커밋 `a3c82ecf`가 기준 커밋에 포함되어 있고, Playwright는 API에 collab RPC 환경을 넘기며 두 시험 묶음 모두 실제 collab을 시작합니다. 현재 `fixme`로 062와 같은 시험에 묶인 063·064도 건너뜁니다.  
**고칠 방향** — 세 `fixme`를 해제해 타입 변환 이동, 복제 후 원본 정리 창, 벌크 실행과 결과 갱신을 확인하세요. 062에는 서로 참조하는 영역의 재연결과 감사 기록 단언도 추가하세요. 현재 본문은 이동과 복제 결과를 확인하지만 이 두 결과는 검사하지 않습니다. [T-P6-402 §할 일 3](D:/project/DBModeler/docs/impl/specs/T-P6-402.md) · [추적 062~064](docs/impl/trace/behaviors/system.json:870)

**[TP6402-02] 높음 · [system-p3cov.spec.ts](e2e/behaviors/system-p3cov.spec.ts:636)**  
**문제** — BH-system-068의 담당 밖 분기에 도달할 시험 계정이 있습니다. 외주 `tmod`는 RQMS 홈에서 403을 받지만, 내부 `tmodin`은 기관 전체를 조회할 수 있고 담당 시스템은 ERP뿐입니다. 기존 `reqRq` 픽스처로 조회와 정리 요청 권한이 갈리는 분기를 검증할 수 있습니다.  
**고칠 방향** — 이 시험을 `tmodin`으로 실행해 RQMS 행의 `aria-disabled`와 사유를 확인하세요. 정상 요청 시험에는 Admin 알림이 도착했는지도 단언하세요. 현재는 요청자 토스트와 영역 유지까지만 확인합니다. [시험 계정](packages/domain/src/test-accounts.ts:34) · [PERMS](packages/rules/src/perms.ts:36) · [추적 068](docs/impl/trace/behaviors/system.json:954)

**[TP6402-03] 높음 · [SystemPage.tsx](apps/web/src/pages/system/SystemPage.tsx:912)**  
**문제** — BH-system-073의 사용 중지 분기는 404에서만 시작합니다. 카탈로그 상세는 삭제된 시스템만 걸러내므로 사용 중지 시스템은 200으로 응답하고 일반 홈이 열립니다. 삭제 E2E도 `DELS` 조회 범위 밖인 `tmod`로 이동을 기대하므로 범위 판정에서 먼저 403이 납니다.  
**고칠 방향** — 조회 권한 안에서 사용 중지 상태도 감지해 설정 권한자 안내와 다른 역할의 대체 시스템 이동을 연결하세요. 삭제와 사용 중지를 각각 `tadm`과 조회 범위가 있는 `tmodin`으로 검증하고, `tmod`는 범위 밖 403 사례로 확인하세요. 이름을 포함한 토스트는 `dbcat.view`와 대상 조회 범위를 모두 통과한 응답에서 근거를 얻을 수 있습니다. [카탈로그 상세](apps/api/src/catalog/catalog.service.ts:221) · [DB 카탈로그 조회 게이트](apps/api/src/dbcat/dbcat-sources.service.ts:88) · [추적 073](docs/impl/trace/behaviors/system.json:1024)

**[TP6402-04] 높음 · [areaLife.ts](apps/web/src/pages/system/areaLife.ts:68)**  
**문제** — 503 `area_doc_pending`을 모두 “아무것도 바꾸지 않았습니다”로 표시합니다. 303 이후 같은 사유는 작업본 반영이나 되돌림 결과가 아직 확인되지 않았을 때도 반환됩니다. 벌크는 이 응답에도 확인 단계를 해제하고 계획을 다시 읽습니다. 현재 단위 시험은 문구만 검증합니다.  
**고칠 방향** — 포트 미구성으로 실행 전에 막힌 경우와 반영 결과 확인 대기를 구별하세요. 구별 가능한 응답 근거가 없다면 결과 확인을 안내하세요. 이동·복제·벌크에서 오류 안내와 창·입력 상태를 함께 검증하세요. [API의 결과 미확정 응답](apps/api/src/area-life/area-life.service.ts:1095) · [벌크 오류 처리](apps/web/src/pages/system/AreaLifeDialogs.tsx:987) · [T-P6-402 §할 일 3](D:/project/DBModeler/docs/impl/specs/T-P6-402.md)

**[TP6402-05] 높음 · [AreaLifeDialogs.tsx](apps/web/src/pages/system/AreaLifeDialogs.tsx:312)**  
**문제** — 대상 시스템을 바꾸면 `keepPreviousData`로 이전 미리보기가 남아 있는데, 실행 버튼은 새 대상 코드로 요청할 수 있습니다. 새 대상 이름 아래에 이전 대상의 타입 변환·참조 영향·차단 여부가 표시된 상태에서 이동이나 복제가 실행될 수 있습니다.  
**고칠 방향** — 선택한 대상과 미리보기 응답의 대상이 일치할 때 실행을 허용하세요. 대상 변경 직후 응답이 늦는 동안 이전 영향 정보로 실행할 수 없는지 검증하세요. [시스템 목업의 대상별 영향 표시](docs/ux/mockups/system.html:200)

### 중간

**[TP6402-06] 중간 · [SystemPage.tsx](apps/web/src/pages/system/SystemPage.tsx:860)**  
**문제** — 073 안내 띠가 `role="note"`이고 복구 링크에 대상 시스템 코드가 없습니다. 설정 탭은 `?sys=`로 시스템을 선택하므로 다른 시스템이 열린 상태에서 복구를 시작할 수 있습니다. E2E도 현재의 역할과 링크를 그대로 기대합니다.  
**고칠 방향** — `role="status"`와 `/settings?sys=<코드>#sys`를 사용하고, 링크를 따라갔을 때 대상 시스템이 선택되는지 확인하세요. [목업](docs/ux/mockups/system.html:130) · [설정 탭](apps/web/src/pages/settings/system/SystemTab.tsx:480)

**[TP6402-07] 중간 · [AreaLifeDialogs.tsx](apps/web/src/pages/system/AreaLifeDialogs.tsx:191)**  
**문제** — 모델러 요청 메뉴는 버전과 신청 시각으로 정리 종류를 추정합니다. 확정본과 결재 문서가 없어도 다른 영역에서 참조하면 서버는 사용 중지로 판정합니다. 이 경우 메뉴와 요청 창에는 삭제가 표시되고, 요청을 보낸 뒤에야 사용 중지로 안내됩니다. Admin도 미리보기 응답 전에는 같은 추정값을 봅니다.  
**고칠 방향** — 권한 범위 안에서 서버의 정리 종류를 받아 메뉴와 창에 일관되게 쓰세요. 참조만 있는 영역으로 검증하세요. [정리 판정](packages/rules/src/area-life.ts:12) · [목업의 메뉴 분기](docs/ux/mockups/system.html:179)

**[TP6402-08] 중간 · [AreaLifeDialogs.tsx](apps/web/src/pages/system/AreaLifeDialogs.tsx:274)**  
**문제** — 미리보기 조회의 403이 일반 실패로 바뀝니다. 이동 창은 공통 실패 토스트만 띄우고, 정리 미리보기는 `null`을 반환해 권한 거절 사유를 잃습니다. 창을 열기 직전에 권한이 바뀌면 사용자가 이유를 알 수 없습니다.  
**고칠 방향** — 조회 실패에도 응답 상태와 사유를 보존하고 공통 권한·세션 처리에 연결하세요. [정리 미리보기](apps/web/src/pages/system/AreaLifeDialogs.tsx:167) · [T-P6-402 §할 일 4](D:/project/DBModeler/docs/impl/specs/T-P6-402.md)

**[TP6402-09] 중간 · [system-p3cov.spec.ts](e2e/behaviors/system-p3cov.spec.ts:770)**  
**문제** — 벌크 픽스처 복구는 순차 실행됩니다. `tmodin` 또는 `tda` 복구가 실패하면 뒤 계정 복구를 시도하지 않습니다. `tmodin`은 읽어 둔 원래 값 대신 `[ERP]`로 되돌립니다. 파일 종료 시 시드 복구가 있지만, 이 훅 안에서 계정 상태를 복구하지 못할 수 있습니다.  
**고칠 방향** — 세 계정의 기존 담당을 모두 저장하고, 한 복구가 실패해도 나머지 계정의 복구를 각각 시도한 뒤 실패를 보고하세요. [파일 종료 시드 복구](e2e/fixtures/scenario-db.ts:224)

**[TP6402-10] 중간 · [assign.json](docs/impl/trace/assign.json:251)**  
**문제** — 작업 지시서와 추적 배정에는 BH-model-563이 포함되지만, 이 diff에는 해당 FK 경고의 구현이나 추적 시험이 없습니다. 배정 메모는 T-P6-501을 가리킵니다.  
**고칠 방향** — 조정자가 담당 작업을 확정해 지시서와 추적표를 맞추고, 해당 작업에서 경고를 단언하는 E2E를 연결하세요. [추적 563](docs/impl/trace/behaviors/model.json:7947)

**[TP6402-11] 중간 · [T-P6-402 §검증](D:/project/DBModeler/docs/impl/specs/T-P6-402.md)**  
**문제** — 작업자 보고에 따르면 구현이 시험보다 먼저 들어가 RED→GREEN 증거가 없습니다. 변경 파일 80% 커버리지도 `areaLife.ts`와 `areaRules.ts`만 수치가 제출됐습니다.  
**고칠 방향** — TDD 순서 위반을 제출 기록에 남기고, 수정 회차의 회귀 시험은 실패를 먼저 확인하세요. 변경 파일별 커버리지와 필수 시험 결과를 함께 제출하세요.

**환경** — 작업자 보고상 `system-p3cov` 3회차는 메모리 부족으로 중단됐습니다. 수정한 3건, 벌크 6건, 073은 실행 확인이 남아 있습니다. 이번 리뷰는 정적으로 수행했고 `git diff --check`는 통과했습니다. E2E는 실행하지 않았으며 파일 변경은 없습니다.

### 조정자 판정(2026-12-18)
- 막는 실패: TP6402-01 ~ 05(높음 5) 모두 채택 → 수정 1(T-P6-402-fix1.md, opus-5-5 medium) + system-p3cov · model-p3cov E2E 전체 재실행(앞 회차 메모리 중단분).
- 073 비권한자 이름: 조정자 답(모르면 이름 없는 문구)보다 작업자 판단(dbcat.view + 대상 조회 범위 통과 응답에 이름이 있으면 사용)이 맞음 — 채택(리뷰 03 고칠 방향과 같음).
- 후속: 06 → F-1842, 07 → F-1843, 08 → F-1844, 09 → F-1845, 10 → F-1846(BH-model-563은 T-P6-501 담당으로 확정 — 배정 메모 그대로).
- 11(TDD 순서 위반 · 커버리지 일부만): 작업자 자진 보고 기록. 수정 1은 RED 먼저 · 바꾼 파일별 커버리지 제출.

## 재리뷰 1 (gpt-6.2-sol · medium, f17dce1c..16010d1e)

치명 0 · 높음 2 · 중간 1 · 낮음 0

**[TP6402-RR1-01] 높음 · [system-p3cov.spec.ts:929](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/system-p3cov.spec.ts:929)**  
**문제** TP6402-01의 062 시험에서 감사 단언 두 개가 서로 다른 처리 단계의 재연결 건수를 모두 양수로 요구합니다. 개발 DB의 정렬에서는 `일괄확정`을 먼저 복제하고, `일괄옮김`을 옮길 때 이미 그 복제본으로 참조를 다시 잇습니다. 이 경우 영역별 작업본 반영 감사에는 재연결이 기록되고, 후처리에서 다시 이을 참조는 없으므로 벌크 요약의 재연결 문구 단언이 실패합니다.  
**고칠 방향** 후처리 재연결을 검증할 수 있게 시험 자료의 처리 순서를 고정하고, 영역별 작업본 반영과 벌크 요약은 각각 해당 단계가 기록하는 값으로 검증하세요. 두 방향의 최종 참조 ID 단언은 유지하세요. [벌크 요약과 후처리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/area-life/area-life.service.ts:960) · [BH-system-062](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/docs/impl/trace/behaviors/system.json:870)

**[TP6402-RR1-02] 높음 · [AreaLifeDialogs.tsx:1046](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/system/AreaLifeDialogs.tsx:1046)**  
**문제** TP6402-04의 벌크 결과 불명 분기는 실행 버튼을 잠그지만 대상 선택은 계속 열어 둡니다. 대상이 바뀌면 `setArmed(false)`가 확인 단계를 해제하고 새 대상의 계획을 조회합니다. 요청이 진행 중일 때도 대상을 바꿀 수 있어, 결과 불명 안내가 실제 실행에 사용한 계획과 다른 계획에 표시될 수 있습니다.  
**고칠 방향** 실행 요청 중과 결과 불명 상태에서는 대상과 실행 옵션을 잠그고, 제출한 계획과 확인 단계를 닫을 때까지 유지하세요. 시험에서 대상 변경 시도 후에도 계획 조회 수와 확인 단계가 유지되는지 확인하세요. [수정 지시 4항](/D:/project/DBModeler/docs/impl/specs/T-P6-402-fix1.md:14)

**[TP6402-RR1-03] 중간 · 후속 · [system-area-life-ui.test.ts:193](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/test/system-area-life-ui.test.ts:193)**  
**문제** TP6402-03의 새 시험은 목록 응답 이후의 동작을 확인합니다. 기존 `TP2407f-R1-02`는 목록을 기다리는 동안 정상 홈과 시스템 전환 메뉴가 열리는지 확인합니다. 사용 중지 시스템의 상세가 먼저 도착했을 때 목록 응답 전까지 주소와 화면이 유지되는지는 어느 시험도 직접 단언하지 않습니다. 현재 구현은 목록 조회 성공까지 사용 중지 판정을 보류합니다.  
**고칠 방향** 상세 `200`을 먼저 반환하고 시스템 목록 응답을 보류한 상태에서 주소 유지와 홈 표시를 확인하세요. 목록을 반환한 뒤 대체 시스템으로 이동하는지도 이어서 단언하세요. [기존 지연 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/test/system-page.test.ts:505)

TP6402-02의 `tmodin` 담당 밖 메뉴·사유와 Admin 알림 단언, TP6402-05의 미리보기 응답 지연 중 실행 차단을 정적으로 확인했습니다. TP6402-03의 삭제·사용 중지별 `tadm`·`tmodin`·`tmod` 사례와 TP6402-04의 포트 미구성 문구 일치 판정 및 이동·복제의 닫기·재조회 경로도 확인했습니다.

`f17dce1c..16010d1e`만 읽기 전용으로 검토했고 `git diff --check`를 통과했습니다. 덧붙인 시험 코드는 정적으로 검토했으며, `system-p3cov`·`model-p3cov`를 포함한 시험은 실행하지 않았습니다.
### 조정자 판정(2026-12-18)
- TP6402-02 · 03 · 05 해결, 04 포트 미구성 문구 판정 · 이동 · 복제 재조회 해결.
- RR1-01(이번 수정이 더한 062 시험 단언이 개발 DB 처리 순서에서 실패 — 회귀) · RR1-02(TP6402-04 미해결분 — 결과 불명 · 요청 중 대상 · 옵션 잠금) → 막는 실패 2 → **수정 2**(T-P6-402-fix2.md, opus-5-5 medium). 수정 1에서 메모리 부족으로 못 돈 E2E system-p3cov · model-p3cov 전체 실행을 수정 2 제출 조건에 포함.
- RR1-03(중간) → F-1848.
- 작업자 자진 보고(시험 파일 덧붙이기 heredoc 2번) — 기록, 수정 2 지시서에 다시 금지.

## 재리뷰 2 (gpt-6.2-sol · medium, 16010d1e..17d1c906)

치명 0 · 높음 1 · 중간 0 · 낮음 0

**[TP6402-RR2-01] 높음 · [AreaLifeDialogs.tsx:940](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/system/AreaLifeDialogs.tsx:940) · RR1-02 미해결**

- **문제** — 요청 중과 결과 불명 상태에서 대상 선택과 옵션 조작은 잠기고 제출한 계획도 유지됩니다. 다만 대상 목록 조회는 계속 활성화되어 있습니다. 일괄 처리로 첫 영역이 옮겨진 뒤 재연결로 목록을 다시 읽으면, API는 그 영역이 옮겨진 시스템을 대상 목록에서 제외합니다. 기본 대상을 사용한 경우 비활성화된 선택 칸과 확인 문구는 새 목록의 첫 시스템을 가리키고, 계획 표는 실제로 제출한 계획을 계속 표시합니다. 목록 재조회가 실패하면 창과 결과 불명 안내도 닫힙니다.
- **근거** — 수정 지시서 2항은 제출한 계획과 확인 단계를 창을 닫을 때까지 유지하도록 요구합니다. 추가 시험은 선택 변경 시도를 검사하며, 대상 목록이 갱신되거나 재조회가 실패하는 경우는 다루지 않습니다. [수정 지시서](/D:/project/DBModeler/docs/impl/specs/T-P6-402-fix2.md) · [대상 목록 API](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/area-life/area-life.service.ts:335)
- **고칠 방향** — 제출 시 대상 코드와 이름을 계획과 함께 고정하고, 잠금 중에는 대상 목록 응답이나 오류가 선택 표시와 안내를 바꾸지 않게 하세요. 결과 불명 상태에서 대상이 목록에서 빠지는 경우를 회귀 시험에 추가하세요.

**RR1-01 해결.** `일괄1확정`·`일괄2옮김`으로 `옮김 → 복제` 순서를 고정했습니다. 요약 감사는 처리 순서와 후처리 참조 1건을, 영역별 작업본 반영 감사는 각 단계의 참조 0건을 단언합니다. 두 방향의 최종 참조 ID 검사도 유지해 단언을 강화했습니다. [062 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/system-p3cov.spec.ts:934)

**시험 자료 수정 4건 확인.** 표준 용어 연결은 협업 API, 기관 담당자 확인은 `admin-requests` API를 사용합니다. 임시 담당 범위는 `finally`에서 복원하고, 회수로 끊긴 공용 페이지는 캐시에서 제거해 후속 시험이 새로 로그인합니다. 라벨 `exact`는 조회 대상만 좁힙니다. 수정에 DB 직접 `insert`는 없으며, 파일 경계에서는 기존 시드 복원 훅이 상태를 초기화합니다. [시험 자료 설정과 정리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/system-p3cov.spec.ts:780)

**BH-model-017 실패는 기존 문제로 분류했습니다.** `f17dce1c..17d1c906`의 변경은 시스템 화면과 해당 시험에 한정됩니다. 후보 등록·연결·승인 API, 모델 화면의 승인 토스트 경로, 모델 시험의 시드 초기화에는 변경이 없습니다. 작업자 보고의 실패 1건은 미해결이며, 기준 커밋에서의 재현은 확인되지 않았습니다. [BH-model-017 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/model-p3cov.spec.ts:748) · [승인 토스트 경로](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/model/cand/useModelCands.tsx:57)

읽기 전용으로 검토했고 `git diff --check`를 통과했습니다. 시험은 실행하지 않았습니다.
### 조정자 판정(2026-12-18)
- RR1-01 해결 · 시드 결함 4건 API 경로 확인. RR2-01(RR1-02 미해결 — 잠금 중 대상 목록 재조회가 표시 · 안내를 바꿈) → **수정 3**(T-P6-402-fix3.md, Codex gpt-6.3-astra · high, D-153).
- E2E model-p3cov BH-model-017(후보 승인 토스트) 1실패 — 402 변경과 무관한 기존 문제로 분류 → F-1855(G6에서 확인).
- 원인 점검(수정 3 진입): 결과 불명 처리 범위가 회차마다 넓어짐(버튼 → 대상 · 옵션 → 목록 재조회). 사양은 분명(창 닫을 때까지 제출 계획 고정) — 이번엔 '제출 스냅샷(대상 코드 · 이름 · 계획)을 따로 두고 잠금 중 모든 표시를 그것에서만 읽기'로 구조를 지정.

## 재리뷰 3 (gpt-6.3-astra · high, 17d1c906..3c0d089c — D-166)

치명 0 · 높음 0 · 중간 1 · 낮음 0

**TP6402-RR2-01 해결.** 요청 중·결과 불명 상태에서 제출 스냅샷으로 대상 코드·이름·DBMS·옵션·계획·안내를 유지합니다. 늦은 목록 응답이나 오류가 표시와 창 상태를 바꾸지 않습니다. 추가 시험 2건도 해당 회귀를 실제로 검증합니다.

**[TP6402-RR3-01] 중간 · 후속 · `apps/web/src/pages/system/AreaLifeDialogs.tsx:974`**

- **문제** — 목록 재조회 실패 후 창을 닫고 동일한 첫 영역으로 다시 열면, 캐시에 남은 `tq.isError` 때문에 새 조회가 끝나기 전에 창이 다시 닫힐 수 있습니다. 스냅샷은 해제되지만 정상 재진입이 막힙니다.
- **근거** — `SystemPage.tsx:835–837`은 닫을 때 쿼리를 무효화합니다. TanStack Query는 기존 데이터가 있는 재조회에서 이전 오류 상태를 유지하며, 창이 닫히면 진행 중인 조회를 취소합니다. 이전 커밋에도 동일한 오류 처리 조건이 있어 이번 수정의 회귀로 분류하지 않았습니다.
- **고칠 방향** — 현재 창을 연 뒤 완료된 조회의 실패만 닫기 조건으로 삼고, 실패 후 닫기·재진입·정상 조회까지 회귀 시험으로 확인합니다.

`17d1c906..3c0d089c` 두 파일만 재리뷰했습니다. `git diff --check`는 종료 코드 0이며, 지시대로 시험 실행·파일 수정·커밋은 하지 않았습니다.
### 조정자 판정(2026-12-18)
- RR2-01 해결(제출 스냅샷 — 잠금 중 목록 응답 · 오류가 표시 · 창 상태를 바꾸지 않음, 회귀 시험 2건) → **통과, main 병합**.
- RR3-01(중간 · 기존 조건 — 재조회 실패 뒤 다시 열 때 캐시 isError로 창이 닫힘) → F-1856.
- 수정 3 뒤 원인 점검 결론: 결과 불명 처리 범위가 회차마다 넓어진 것은 지시서가 '무엇을 잠그는가'만 적고 구조(제출 스냅샷)를 정하지 않았기 때문. 수정 3 지시서에 구조를 정해 주자 한 번에 해결 — 앞으로 결과 불명 · 잠금류 지적은 지시서에 구조를 먼저 정한다(사용자 요청 A안과 같음).
