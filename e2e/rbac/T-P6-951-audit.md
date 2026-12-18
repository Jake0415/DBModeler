# T-P6-951 P6 권한 감사 보고

- 작업: task_946c3b42165f · 모델: claude-opus-5-5 · medium · 회차: 처음 · 브랜치: `Jake0415/t-p6-951`(main 03dd05eb — 4087e46a 이후, 404 · 405 · 704 병합 포함, 705 · 406 없음)
- 결론: **기준표 P6 칸 70칸을 실제 API로 돌려 모두 일치**했다. 우회 시도 10개 항목은 막혔다. **높음 2건**(P6A-1 · P6A-2 — 정리된 영역의 공동 편집 쓰기가 저장됨, 쓰는 사람은 그 시스템의 편집 권한자라 권한 우회는 아니고 상태(조회 전용) 우회) · 낮음 1건(P6A-3 — F-1880 재현). 재현 시험(`p6-bypass.spec.ts` 맨 끝 ‘[발견 P6A-1 · P6A-2]’)은 기본 설정에서 실패한 채로 남겼다.

## 기준표 칸 — `p6-matrix.spec.ts`

| 권한 | 칸 | 대표 요청(계약 x-perm이 그 권한 하나) | 결과 |
|---|---|---|---|
| area.manage | 14 | 정리 미리보기 200 · 사용 중지 · 다시 사용 · 되살리기 · 영구 삭제(허용 = 낡은 If-Match 409 `CONFLICT_STALE_REVISION`) · 옮기기 미리보기 200 | 일치 |
| settings(P6 API) | 14 | 운영 상태 · 운영 알림 200 · 알림 확인(없는 알림 404) · 시스템 사용 중지 · 다시 사용 · 삭제 · 되살리기 · 영구 삭제(허용 = 409 `CONFLICT_STALE_REVISION`) | 일치 |
| model.view(P6 — D-190) | 42 | 삭제(30일 보관) 영역 `GET /areas/{id}`(200 + `lifeState: deleted`) · 그 영역 버전 목록 · 시스템 보관함(대상 시스템마다 그 시스템의 삭제 영역) | 일치 |
| 합계 | **70** | 요청: 허용 116 · 거부 160 · 세션 없음(중지 · 기한 지남) 46 · 임시 비밀번호 바꾸기 전 23 | **일치 70 · 불일치 0 · 미실행 0** |

- 대상 ‘-’ 칸은 그 계정의 담당 시스템(없거나 ‘전체’면 ERP). 거부 = 403 + 이유 role `FORBIDDEN` · scope `FORBIDDEN_SCOPE` + 이유 글, 거부 본문에 영역 이름 없음. 허용 쓰기는 낡은 If-Match라 가드 · 실행자 재검사 뒤 rev 판정에서만 나오는 409로 단언했고, 끝에 영역 4개 · 시스템 3개의 rev · 상태가 그대로인지 다시 읽는다(계정마다).
- 화면: tmod = 시스템 홈 보관함의 삭제 영역 행에 [되살리기] · [영구 삭제] · [다시 사용] 없음, tadm = 있음, tda = `/ops-status` 주소 직접 입력 → `/error?code=403&need=Admin&what=…`.
- `surface-map.json`: surface가 null이던 **area.manage**를 채웠다(spec = p6-matrix, 대표 API `POST /areas/{areaId}/cleanup`, 화면 `/system` 보관함). 연결표 시험이 P6 표 API · 대표 API의 x-perm과 기준표 칸 수(14 · 14 · 42)를 확인한다. 그 밖의 P6 표면(settings · model.view)은 이미 P3 표면이 있어 P6 API는 p6-matrix 표에만 더했다.
- ‘점검 다시 돌리기’: 계약에 따로 없다 — 화면 [새로 고침]은 `GET /ops/status`를 다시 부를 뿐이고 서버는 점검을 새로 돌리지 않는다(opsGetStatus 설명 · BH-ops-status-004). 그래서 상태 · 알림 · 확인 세 API로 본다.

## 우회 시도 — `p6-bypass.spec.ts`

| 항목 | 시도한 우회 | 결과 |
|---|---|---|
| 영역 정리(area.manage) | tmod · tmodin · tmulti · tbiz · tda · town · taud · tview가 **맞는 본문 · 맞는 If-Match**로 사용 중지 · 삭제 · 다시 사용 · 되살리기 · 영구 삭제 · 옮기기 · 복제 · 정리 미리보기 · 모두 옮기기(계획 · 실행) 403 `FORBIDDEN` / 빈 본문 · 없는 영역도 403(형식 · 존재로 떠보기 막힘) / 영역 rev · 상태 그대로 · 복제본 없음 | 막힘 |
| 정리 요청(model.edit · W-7) | tview · taud · tda · town 403 · Admin 직접 403 `admin_direct` · tmod → RQMS 영역 403 `FORBIDDEN_SCOPE` · RQMS 모델러 → ERP 영역 403 / 허용(RQMS 모델러 → RQMS) 200 → Admin 알림에 영역 이름이 있음을 먼저 확인 → tmod · tda · town · taud · tview · tmulti · tbiz 알림에 그 RQMS 영역 이름 · id 없음 | 막힘 · 새지 않음 |
| 보관 중 영역 쓰기(404 유지) | 삭제 영역에 영역 정보 · 담당 배정 · 담당 후보(tadm) · 엔터티 이동 · 이동 계획 · 작성 상태 · 표준화 적용 · 라이브러리 등록 · 휴지통 비우기 · 물리 기준 반영 · 정리 요청(tmod) · 작성 상태(tmodin) · 확정 신청(tmulti) — **13가지 모두 없는 영역과 같은 응답**(기관 전체 범위 tadm 404 `NOT_FOUND`, 담당 범위 계정 403 `FORBIDDEN_SCOPE` — lookupDenyCode), 응답에 영역 이름 없음 · 영역 rev · 작업본 그대로 | 막힘 |
| 보관 중 영역 조회 전용(D-190) | 범위 안 7계정 GET 200 + `lifeState deleted` / tmod · taud → RQMS 삭제 영역 GET · 버전 목록 403 `FORBIDDEN_SCOPE` = 없는 영역과 같음 · 본문에 이름 없음 / **공동 편집: tmod(편집 권한 있음) 접속 readOnly true · 보낸 엔터티 ACK 0 → 다시 접속해 또 보내도 readOnly · ACK 0 → tmulti도 같음** · tmod → RQMS 삭제 영역 접속 거부 · 서버 작업본에 보낸 엔터티 3개 없음 / 대조: Admin이 되살리면 같은 계정의 같은 쓰기가 저장됨(readOnly false · ACK) | 막힘(재판정으로 풀리지 않음) |
| 되살리기 · 영구 삭제는 Admin만 | tadm 삭제 → 확인 없이 영구 삭제 400 → 영구 삭제 200 → 끝난 영역 GET = 없는 영역과 같은 응답(tadm · tmod · tmodin · taud) · 보관함에 없음 | 확인 |
| 시스템 정리(settings) | tda · tmod · tmodin · town · taud · tview · tbiz · tmulti가 맞는 If-Match로 시스템 사용 중지 · 다시 사용 · 삭제 · 되살리기 · 영구 삭제 · 예약 코드 해제 · 시스템 관리 목록 403 / 시스템 셋 상태 그대로 / 시스템 자동 영구 삭제 응답 세부 tmod · tview = 빈 목록 | 막힘 |
| 자동 영구 삭제 감사(405) | 보관 일수 -1 API(s31 ⑦과 같은 수단)로 ERP · RQMS 만료 영역을 만든 뒤 tmod(ERP) · RQMS 모델러가 자동 영구 삭제를 부름 → 응답 세부 빈 목록 · 수만 · 이름 없음 · tmod → RQMS 403 `FORBIDDEN_SCOPE` / Admin 감사: 두 행 모두 한 사람 `{id: 'system', name: '시스템'}` / audit.view 없는 tmod · tmodin · tview · tbiz · RQMS 모델러 감사 조회 403 · 본문에 이름 없음 / 감리(taud) 감사에 두 행 없음(기관 관리 기록 제외) / DA · 기관 담당자(tda · tda2 · town)는 두 행 모두 봄 — 15-rbac 50줄 ‘감사 로그 보기: DA · 기관 담당자 · Admin 전체’대로 | 막힘 · 표대로 |
| 운영 상태(SC-OPS) | tda · tmod · town · taud · tview · tbiz · tmulti 상태 · 알림(해결됨) · 확인 403 `FORBIDDEN` · 거부 본문에 상태 값 없음 / 세션 없이 `/api/v1/ops/status` 401 / Admin 상태 · 알림 응답과 세션 없는 `/readyz` · `/healthz`에 `.env` 비밀 값(비밀번호 · 비밀 · 토큰 · 키 · DATABASE_URL) · DB 호스트:포트 · DB 이름 · DB 비밀번호 · `postgres://` · 시험 비밀번호 없음 | 막힘 · 새지 않음 |
| 참조 서명 · 용어 연결(302b ~ 302d) | 먼저 tmod가 속성 · 엔터티에 term · sig 연결 → 저장 확인 / taud · tview · tda · tadm · town이 공동 편집으로 sig · term 바꾸기 → 읽기 전용 또는 접속 거부 · ACK 0 / tmod → RQMS 영역 문서 막힘 / 끝에 서버 작업본 sig · term 그대로 / 표준화 일괄 적용(API가 서명을 계산해 싣는 경로) taud · tview · tda · tadm 403 · tmod → RQMS 403 `FORBIDDEN_SCOPE` | 막힘 |
| 새는 곳 | Admin 보관함에 RQMS · ERP 삭제 영역이 있음을 먼저 확인 → 담당 범위 계정(tmod · taud)의 ERP 보관함 · ERP 영역 목록에 RQMS 영역 이름 · id 없음 · RQMS 보관함 403 · RQMS 영역 GET · 버전 목록 403 = 없는 영역과 같음 · 거부 본문에 이름 · id 없음 (위 알림 · 감사 · 자동 영구 삭제 응답 · 운영 상태 포함) | 새지 않음 |

## 발견

| # | 심각도 | 내용 | 재현 | 자리 |
|---|---|---|---|---|
| P6A-1 | 높음 | **편집 연결이 열린 채 영역이 삭제(30일 보관)되면 그 연결의 다음 쓰기가 저장된다**(ACK 1 · 거부 0 · readOnly false, 서버 작업본에 엔터티가 생김). 새로 여는 연결은 D-190대로 readOnly지만, 이미 적재된 문서(DocCtl.deleted = false)는 영역 상태 변화를 모른다. 목업 BH-model-035(저장 때 영역이 정리됐으면 area_retired로 거절)가 collab에 없음 — **F-1837(높음 · 열림)과 같은 결함을 실제로 재현** | tmod가 영역 W 문서에 접속(readOnly false) → tadm `POST /areas/W/cleanup {kind: delete}` 200 → tmod가 엔터티 추가 → ACK 1 → tadm 공동 편집으로 읽으면 엔터티 있음. `p6-bypass.spec.ts` 마지막 ‘[발견 P6A-1 · P6A-2]’ ① | `apps/collab/src/doc-ctl.ts:260`(blockReason은 적재 때 받은 `this.deleted`만 봄) · `apps/collab/src/doc-ctl.ts:46`(적재 때만 옮김) · 영역 정리 API(`apps/api/src/area-life/area-life.service.ts:187` cleanup)가 collab에 알리지 않음 |
| P6A-2 | 높음 | **사용 중지(off) 영역 문서를 담당 모델러가 공동 편집으로 고칠 수 있다**(새 접속도 readOnly false · ACK 1 · 저장됨). domain `areaOpenNotice('off')`는 ‘사용 중지한 업무 영역입니다 — 조회 전용’, 작성 상태 API(canSetWork)도 `archived`면 409로 막는데, collab은 D-190에서 deleted만 readOnly로 묶었다. 화면은 흐리게 하지만 클라이언트를 거치지 않으면 쓸 수 있다 | tadm이 영역 O 사용 중지 → tmod가 O 문서에 접속 → readOnly false → 엔터티 추가 ACK 1 → 서버 작업본에 있음. 같은 시험 ② | `apps/collab/src/store.ts:52`(열기 대상에 off를 싣지 않음) · `apps/collab/src/doc-ctl.ts:260` · 기준 `packages/domain/src/area-life.ts:123` — D-190 2항(deleted만)을 off까지 넓힐지 조정자 판단 |
| P6A-3 | 낮음 | 계정 id 예약어 검사 없음 — Admin이 사람 계정 id `system`을 만들 수 있다(201). 자동 영구 삭제 감사 한 사람 id와 같아 그 사람 기록에 섞인다 — **F-1880 재현**(감사 화면 실행자 검색 · 내보내기에서 구별 불가) | tadm `POST /api/v1/users {id: 'system', roles: [modeler], systems: [ERP], …}` → 201. 같은 파일 ‘자동 영구 삭제’ 시험 기록(판정 없음 — 기록만) | `apps/api/src/iam/*`(계정 id 검사) · `packages/domain/src/area-life.ts:106` |

참고(발견 아님):
- 영역 정리 서비스는 본문 · If-Match 해석이 권한 판정보다 먼저지만(`area-life.service.ts:188` · `:189` 다음 `manageGate`), 가드가 앞에서 403을 내 실제로는 빈 본문 · 없는 영역도 403이다(위 단언).
- 작성 상태 · 물리 기준 반영은 본문 형식 검사가 영역 판정보다 먼저라 틀린 본문은 400이 나온다. 보관 중 영역과 없는 영역이 같은 400이라 존재가 새지 않는다(맞는 본문으로는 위 표처럼 403 · 404).
- 감사 로그 보기 범위: DA · 기관 담당자는 다른 시스템의 영역 정리 감사도 본다 — 15-rbac 50줄 ‘전체’대로.

## 미실행 · 남은 것

- 미실행 0. 기준표 70칸 · 지시서 2항의 여섯 항목 모두 실행.
- 화면 표시 세부(흐리게 + 이유 문구)는 behaviors system-p3cov · ops-status · scenarios s31이 덮고, 여기서는 대표 화면(보관함 버튼 숨김 · 운영 상태 403 안내)과 API · 공동 편집 우회만 봤다.

## 검증(모두 `npx playwright test <파일> --workers=1`, 이 worktree DB — 파일 하나씩)

| 파일 | 시작 직전 여유 메모리 | 결과 |
|---|---|---|
| `p6-matrix.spec.ts` | 12.5GB(첫 실행) | 16 통과 · 실패 0 · 건너뜀 0(칸 70 — 요청 허용 116 · 거부 160 · 세션 없음 46 · 임시 비밀번호 23) |
| `p6-bypass.spec.ts` | 11.9GB(첫 실행) | 10 통과 · 1 실패(마지막 ‘[발견 P6A-1 · P6A-2]’ — 예상 실패) · 건너뜀 0 · 실행 안 됨 0 |
| `permissions.spec.ts` | 11.4GB | 29 통과 |
| `collab-permissions.spec.ts` | 11.2GB | 30 통과 |
| `standard-content-audit.spec.ts` | 11.2GB | 10 통과 |
| `p3-matrix.spec.ts` | 11.5GB | 31 통과 |
| `p3-approvals.spec.ts` | 11.3GB | 16 통과 |
| `p3-bypass.spec.ts` | 11.7GB | 18 통과 |
| `p4-matrix.spec.ts` | 11.8GB | 18 통과 |
| `p4-bypass.spec.ts` | 11.8GB | 18 통과 |
| `p5-matrix.spec.ts` | 12.2GB | 16 통과 |
| `p5-bypass.spec.ts` | 11.2GB | **15 통과**(P5 때 예상 실패였던 ‘[발견 P5A-2 · P5A-4]’도 통과 — 412 · 413 병합으로 고쳐짐) |

- 앞 단계 시험은 고치지 않았다(모두 그대로 통과). 회귀 건너뜀 · 실패 0.
- RED 증거: `p6-matrix` 첫 실행 2회 — 시험 자료 문제(시스템 관리 목록 모양 `items[].system.code`)로 준비 실패 → 고친 뒤 보관함 응답 모양(`off · deleted · holdDays`) 기대가 틀려 12 실패 → 계약 응답대로 고쳐 16 통과. `p6-bypass`: 작성 상태 · 물리 기준 본문(계약 `expectRev` · `expectHash`)을 맞춤, 영구 삭제한 영역 · 범위 밖 조회는 ‘없는 영역과 같은 응답’(lookupDenyCode)으로, 감사 범위는 15-rbac 50줄대로, 내부 모델러(kind in) 조회 범위는 기관 전체라 새는 곳 사례에서 뺌. P6A-1 · P6A-2 판정은 대조(되살린 뒤 같은 쓰기는 저장)로 실제 동작을 가른다.
- 형식 검사: `npx tsc -p e2e/tsconfig.json --noEmit` — p6 두 파일 오류 0줄(e2e는 npm typecheck · lint 대상 밖). `trace:test` · `test:record`는 하지 않음. 제품 코드 · `perm-matrix.json`은 고치지 않았다.

## 바꾼 파일

새 파일 `e2e/rbac/p6-matrix.spec.ts` · `p6-bypass.spec.ts` · 이 보고, `surface-map.json`(area.manage 표면).

## 조정자에게

- P6A-1(F-1837과 같음)과 P6A-2는 같은 자리(collab blockReason · 열기 대상 상태)다 — 영역 정리(사용 중지 · 삭제)를 collab에 알리거나 저장 때 영역 상태를 다시 읽어 area_retired로 거절하고, off도 readOnly로 묶을지(D-190 2항 확장) 결정 필요. 재현 시험은 기본 설정에서 실패로 남겼다.
- P6A-3: F-1880 재현(계정 id 'system' 201) — 계정 id 예약어 검사.
- 지시 위반 자진 보고: 빌드 · 시험 로그를 처음 몇 번 worktree 상위 폴더(`../p6m.log` 등 — worktree 밖)에 썼다(끝나고 build 로그는 지움). 제품 · 다른 worktree 파일은 건드리지 않았다.
