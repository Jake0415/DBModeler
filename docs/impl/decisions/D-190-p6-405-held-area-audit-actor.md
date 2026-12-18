# D-190 삭제(30일 보관) 영역 조회 전용 열기 · 자동 영구 삭제 감사 한 사람 — T-P6-405 구조

- 날짜: 2026-12-18 · 조정자 결정(위임 모드) · 사후 검토 대기
- 배경: T-P6-801 시나리오 QA s31 ⑧ 제품 결함 2건(보고 — 자동 영구 삭제 감사 actor null, F-1836 삭제 영역 모델 열기가 다른 영역을 편집 가능하게 엶). 구조는 코드 조사(Plan) 결과.

## 결정
1. **감사 한 사람**: 자동 영구 삭제(api area-life.service.ts:142 · worker jobs/area-purge.ts:110 · 117)는 `AREA_AUTO_PURGE_ACTOR`(id 'system', name '시스템') — 목업 audOf `{who:'시스템', whoId:'system'}`과 같다. 같은 트랜잭션의 unassign 행도 같다. e2e system-p3cov.spec.ts:714의 `actor.id === null` 기대는 `'system'`으로 바꾼다(domain 상수 · 목업 기준). audit 칸은 nullable text · FK 없음 → packages · 마이그레이션 없음. 위험: 실제 로그인 id 'system' 사용자가 생기면 '내 기록'에 섞임 → F-1880.
2. **보관 중 영역 읽기**: `GET /areas/{id}`(areasGet)는 model.view 범위 안이면 보관 중 영역도 200 + `lifeState`(live · off · deleted) · `purgeDate`(deleted일 때만). `areasList`는 계속 제외. 쓰기 게이트(area.info 등)는 404 유지. 모델 버전 목록(basis.ts areaFor)과 collab 열기(store.ts readTarget · readVersion)도 보관 중 영역을 읽되 **collab은 readOnly 강제**(doc-ctl blockReason에 deleted → 'read-only' — 재판정이 풀지 못하게). 새 권한 없음.
3. **계약**: catalog.openapi.json Area에 선택 칸 `lifeState` · `purgeDate` 더하기(더하기만) — 작은 계약이라 **같은 작업(T-P6-405)에서 첫 커밋으로** 한다(계약 담당 역할 겸함, 지금 다른 packages 작업 없음). 생성물은 api:export · api:generate로만.
4. FE: modelRules.ts deletedAreaOf가 이미 lifeState · purgeDate를 읽음 — 캐스트 정리만. 안내 문구는 domain areaOpenNotice('deleted', purgeDate)(목업 model.html:262) · 흐림 이유 '사용 중지 · 삭제한 업무 영역입니다'.
- 되돌리기: 1은 상수 한 줄(api · worker), 2는 areaGate held 매개변수 · collab deleted 플래그.
