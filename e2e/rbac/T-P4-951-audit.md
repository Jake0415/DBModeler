# T-P4-951 P4 권한 감사 보고

- 작업: task_896add65bc83 · 모델: claude-opus-5-5 · medium · 회차: 처음 · 브랜치: `Jake0415/t-p4-951`(main 7372c220 기준)
- 결론: **기준표 칸은 실행한 칸이 모두 일치**했고, R-행 13개를 우회 시도로 확인했다. **치명 · 높음 발견 없음**. 낮음 1건, 미실행 3묶음(아래).

## 기준표 칸

| | 칸 수 | 결과 |
|---|---|---|
| `p4-matrix.spec.ts` admin.confirm | 14 | 일치 14 — 허용 2(town · town2: 서버 판정 `canConfirm true · deny null` + 마지막에 **각각 대기 중인 요청을 실제 확인 200 → 요청 `ok` · 정책 반영(finalDict false)**, 끝난 요청 다시 확인 409 `CONFLICT_STATE already_decided`), 거부 12(실제 확인 POST 403 · 중지 · 기한 지남 세션 없이 401 · 임시 비밀번호 바꾸기 전 403) |
| `p4-matrix.spec.ts` P4에 생긴 API(settings 6 · users 6 · audit.view 1) | 42 | 일치 42(요청: 허용 20 · 거부 136 · 세션 없음 26 · 임시 비밀번호 바꾸기 전 13). 허용 요청은 있는 대상(PJ-01 · tview)으로 보내 **읽기 200 + 본문 키, 쓰기는 계약 입력 오류(400 코드 · 필드), 감사 내려받기 200 CSV 첨부**를 그대로 단언(수정 1 — 경로 없음 404 · 가드 막힘과 구별) |
| 비운 칸 | area.manage 14 · dbcat.* 98(view 42 · collect 42 · source 14) | 미실행 — area.manage API 없음(R-20, P6) · DB 카탈로그 P5 |

- `surface-map.json`: admin.confirm을 채웠다(API `POST /admin-requests/{id}/confirm` · 화면 결재함 › 확인 요청). area.manage는 아직 operation 0건이라 비운 그대로.
- admin.confirm 거부 칸의 tadm은 확인 경로 가드(admin.confirm · users 중 하나)를 users로 통과하고, 정책 · 역할 요청의 확인 권한(admin.confirm)에서 막힌다 — 판정 이유는 `self_request`(시험 계정 가운데 정책 · 역할 요청을 낼 수 있는 사람이 tadm뿐이라 ‘남이 낸 요청을 tadm이 확인’ 칸은 만들 수 없다).
- P4_MORE 연결표 시험: 각 API가 계약에 있고 x-perm이 그 권한 하나인지 확인.

## R-행 13개 — `p4-bypass.spec.ts`

| R | 시도한 우회 | 결과 |
|---|---|---|
| R-01 | 결재 정책 API · 시스템 설정(PATCH /systems/ERP finalModel) 두 저장 경로로 느슨하게 → 바로 적용 안 됨 · 신청자 확인 · 거절 403 self_request · 확인 권한 없는 7계정 확인 · 읽기 · 취소 403 · 기관 담당자의 남의 요청 취소 403 · 거절 뒤 · 취소 뒤 · 기한(7일) 지난 뒤 확인 409 · 감사(거절 · 취소 · 확인) | 모두 막힘 |
| R-03 | 사용자 수정(DA 더하기) · 새 계정(Admin) · 담당 넓히기(DA ERP→+RQMS) · 겸임(DA+기관 담당자) · 본인 역할 변경 요청 — 모두 확인 대기 · 대기 중 역할로 승인 시도 막힘 · 받는 사람(town2) 확인 403 self_target · 본인 요청 신청자 확인 403 · Admin 확인만으로 역할 안 생김(409 not_applied) · 남의 요청 취소 막힘 · 낮은 역할 · 빼기는 바로 | 모두 막힘 |
| R-08 | 모델러 · 조회만 위임 403 · 다른 역할 · 자기에게 위임 409 · 위임 없이 담당 밖 최종 승인 · 기간 전 대리 승인 · 원 담당자 단계 밖(DA) 문서 · 남의 위임 끝내기 · 위임 종료 뒤 대리 승인 모두 막힘(대조: 기간 안 대리 승인 200, 원 담당자 승인 200) | 모두 막힘 |
| R-09 | 외주 · 감리 계정 기한 없이 만들기 400 · 외주 기한 지우기 400 · 기한 지난 계정 로그인 · 비상 로그인 401 | 모두 막힘 |
| R-10 | 사업 종료 창 · 종료를 users 없는 6계정 403 · Admin이 인수자를 종료 대상 · 조회만 · 중지 · 없는 계정으로 · 사업 밖 계정 일괄 중지 · 개정 번호 다름 → 저장 안 됨, 아무도 중지 안 됨 | 모두 막힘 |
| R-12 | 감리: 진행 중 문서 404(목록에도 없음) · 끝난 문서 열람 · 감사 로그 범위(ERP) 안 · 기관 관리 기록 없음 · 정책 · 관리 요청 · 사용자 · 사업 · 영향 보기 403 · 진행 문서 댓글 · 승인 · 반려 404/403 · 기한 지우기 400 · 감사 내려받기 허용 / 조회만: 감사 로그 · 내려받기 · 산출물 만들기 403 | 모두 막힘 |
| R-13 | 외주 계정에 담당 ‘전체’ — 첫 저장은 안내만, 저장 안 됨(화면 + API 값) | 확인 |
| R-16 | 영향 보기 users 없는 5계정 403 · 늘고 주는 권한 · 확인 대상(gate confirm) · 감사에 담당 시스템 코드 전후 · 역할 전후 | 확인 |
| R-21 | 9계정이 마이페이지 권한표를 같은 데이터로 읽음 · 고치는 경로(PUT · POST · PATCH) 없음 · settings 없는 5계정 결재 정책 403 · 조회만 화면: 설정 권한표 403 · 마이페이지 표 열림 · 입력 칸 없음 | 확인 |
| R-22 | 설정 › 권한표 결재 줄 배지 ‘사전 전체 · 모델 담당’ · 영역 관리 · 내보내기 · 감리 줄 · 마이페이지 표에 같은 줄 | 확인 |
| R-23 | Admin 홈 ‘기관 담당자 확인 대기 · 내 신청’ · 조회만 · 감리 홈에 확인 대기 · 결재 공백 · 만료 예정 · 요청 번호 없음 · 결재 집계 · 확인 대기 목록 403 | 확인 |
| R-25 | 설정 메뉴 숨김 · 주소 직접 403(모델러 · 감리 · 조회만 · 기관 담당자) · 자기 계정 담당 시스템 체크 흐리게 · API로 자기 담당 바꾸기 막힘 · 기관 담당자 수에서 중지 계정 빠짐 | 확인 |
| R-26 | 엑셀 ERD 가져오기 버리기 · 취소(적용 뒤 undo): 편집 권한 없음 · 다른 시스템 · 감리 · 조회만 403 · 올린 본인도 담당 회수 뒤 403(재로그인해도 403) · 대조: 되돌린 본인 200 | 권한 재확인 확인 · **잠금 재확인 미실행** |

그 밖(태그 없음 — R-행이 아님): 마이페이지(203b) 남의 세션 끝내기 404 · 남 지정 매개변수 무시 · 프로필 저장에 남 id 끼워도 남 값 그대로 · 계정 중지 뒤 열린 세션 읽기 · 쓰기 401 · 역할 회수 뒤 위임 403 / 비상 로그인(로컬 모드에서 Admin도 409 · 중지 · 기한 지남 · 틀린 비밀번호 401 · 인증 방식 읽기 · 저장 users만) / 볼 수 없는 관리 요청 번호 · 다른 시스템 영역 이름이 알림 · 결재 목록 · 검색에 안 나옴.

## 발견

| # | 심각도 | 내용 | 재현 | 자리 |
|---|---|---|---|---|
| P4A-1 | 낮음 | 위험한 겸임(Admin+DA · Admin+기관 담당자 · DA+기관 담당자)의 **사유**를 서버가 받지 않는다. 화면(목업 settings.html riskyCombo)만 경고 · 사유를 받고, API `PATCH /users/{id}`는 사유 없이 저장(높은 역할이라 확인 대기로 가므로 권한 상승은 없음). `why`를 보내면 400 VALIDATION_MALFORMED. API로 바꾸면 감사에 겸임 사유가 남지 않는다 | tadm `PATCH /users/tda2 {roles:[da, owner], systems:[RQMS]}` → 200 + role_grant 요청 | 계약 `apps/api/src/org/org-contract.ts:958`(영향 보기 `risky` — ‘있으면 사유 필수’) ↔ `apps/api/src/iam/`(riskyCombo 판정 없음 · `why` 칸 없음) · `p4-bypass.spec.ts` ‘[R-03] 위험한 겸임’ |

참고(발견 아님): 모델 엑셀 가져오기 버리기 · 취소는 계약대로 **담당 시스템 model.edit면 올린 사람이 아니어도** 할 수 있다(tmodin이 tmod의 묶음을 버림 200). R-26 문장은 ‘취소 시점 권한 · 잠금 재확인’만 요구해 어긋나지 않는다 — 올린 사람만으로 좁힐지는 조정자 판단.

## 미실행 · 남은 것

1. **R-26 잠금 재확인**: 적용한 가져오기 버전을 확정 신청(결재 중)으로 만들어야 하는데, 가져온 모델이 모델 검증(엔터티 정의 · 표준 용어)에 막혀 422. 코드상 `model-imports.service.ts` undo가 review면 409 LOCK_HELD. 시험 자료(검증을 통과하는 가져오기 파일)가 필요.
2. ~~**비상 로그인 SSO만 모드**~~ → T-P4-G6S3(F-1498)에서 실행: `p4-bypass.spec.ts` ‘비상 로그인 SSO만 모드(F-1498 · D-155)’ — Admin 아닌 계정 403 AUTH_SSO_ONLY · 허용 망 밖 Admin 403 · 거절 감사(not_admin · network) · 성공 감사 · 끝나면 ID만으로 되돌림. 시험 API는 `scripts/playwright-reporters.mjs` mockIdpServerEnv로 모의 IdP SAML 값을 받는다(D-156).
3. 기준표 area.manage 14칸(API 없음 — P6) · dbcat.* 98칸(view 42 · collect 42 · source 14 — P5).
- 덜 덮은 문장: R-09 ‘사용자 목록 소속 · 기한 열 · 7일 안 만료 거르기’, R-25 ‘중지 창의 처리할 결재’, R-01 ‘대기 중 설정 띠’는 화면 동작이라 behaviors 시험(settings-users-p4 · settings-org · p4-106)에 맡기고 여기서는 권한 우회만 봤다.

## 검증(모두 `npx playwright test <파일> --workers=1`, 이 worktree DB)

| 파일 | 결과 |
|---|---|
| `p4-matrix.spec.ts` | 17 통과 · 실패 0 · 건너뜀 0 |
| `p4-bypass.spec.ts` | 16 통과 · 실패 0 · 건너뜀 0 |
| `p3-matrix.spec.ts` | 31 통과(첫 실행 1 실패 → 아래 고침 뒤) |
| `p3-approvals.spec.ts` | 16 통과(첫 실행 1 실패 · 15 실행 안 됨 → 아래 고침 뒤) |
| `p3-bypass.spec.ts` | 18 통과 — P3 감사 발견 A-1 · A-2 재현 시험도 이제 통과(고쳐짐) |
| `permissions.spec.ts` | 29 통과 |
| `collab-permissions.spec.ts` | 30 통과 |
| `standard-content-audit.spec.ts` | 10 통과 |

- 앞 단계 시험 2건은 **P4에서 의도적으로 바뀐 동작** 때문에 낡아 실패해서 계약에 맞췄다(단언을 약하게 하지 않음): ① `p3-matrix` 공개 operation 목록에 P4 로그인 전 API 5개(auth/options · sso/start · sso/saml/acs · sso/oidc/callback · break-glass — 계약 `@public`) 추가 ② `p3-approvals` 준비 단계의 RQMS 최종 승인 끄기가 이제 사유 + 기관 담당자 확인(R-01)이라 사유를 보내고 town이 확인한 뒤 꺼졌는지 확인.
- `npm run typecheck` · `npm run lint` 통과(둘 다 e2e 폴더는 보지 않는다 — 새 두 파일은 `tsc --strict --noEmit`로 따로 0 오류). `trace:test` · `test:record`는 하지 않음.

## 바꾼 파일

`e2e/rbac/surface-map.json`(admin.confirm 채움) · `p3-matrix.spec.ts` · `p3-approvals.spec.ts`(위 고침) · 새 파일 `p4-matrix.spec.ts` · `p4-bypass.spec.ts` · 이 보고.

## 수정 1(리뷰 1 높음 8 · 중간 1) — claude-opus-5-5 · medium

| 지적 | 고친 단언 |
|---|---|
| TP4951-01 | P4_MORE 허용 칸: PJ-99 → 있는 PJ-01. 호출마다 계약 응답(`ok`)을 적고 상태 · 코드 · 필드(쓰기 400: org/info · projects `VALIDATION_FORMAT name`, PATCH projects `VALIDATION_REQUIRED_INPUT to`, org/mail `VALIDATION_MALFORMED`, close `VALIDATION_FORMAT pick`, role-impact `VALIDATION_FORMAT userId`, auth/policy `VALIDATION_FORMAT mode`, stop `VALIDATION_REQUIRED_INPUT why`) · 200 본문 키 · 감사 CSV(첨부 · 머리줄)를 그대로 단언 |
| TP4951-02 | town이 기준표 요청을, town2가 새 대기 요청을 각각 실제 확인 → 요청 `ok` · 정책 꺼짐 확인 → tadm 켜기(바로). 끝난 요청 다시 확인 = 409 `CONFLICT_STATE already_decided` |
| TP4951-03 | R-26 거부 계정이 허용 계정의 미리보기 seq로 **실제 취소(dryRun false)**를 보냄. 편집 권한 없음(DA · 감리 · 조회만) = `FORBIDDEN`, 편집 권한 있고 범위 밖(모델러 tmodin을 잠시 RQMS로 · 담당 회수된 tmod) = `FORBIDDEN_SCOPE` — 버리기 · 취소 둘 다. 거부 뒤 묶음 상태 · 개정 그대로, 대조로 본인 같은 seq 취소 200 |
| TP4951-04 | R-12 감리 감사 내려받기 200 + CSV 머리줄 + ‘감리 범위(ERP’ · 확정본 있는 영역(최종 승인까지)에서 감리 산출물(pii_cols) 202 → done → 파일 200 첨부 · 내용 있음. 진행 문서 댓글 404 `NOT_FOUND` · 승인 · 반려 403 `FORBIDDEN`(detail.perm 결재 권한) — 전후 단계 · 개정 · 이력(댓글 포함) 같음 |
| TP4951-05 | R-08 정상 대리 승인 이력 마지막 = `approve · who town2 · forId town · step final`. 대리인 자기 신청(town2 모델러 잠시 더해 사전 신청 → 최종 단계) 대리 승인 403 `FORBIDDEN own_request` · 단계 · 개정 · 이력 수 그대로 |
| TP4951-06 | R-09 기한 없이 만들기 · 기한 지우기(외주 · 감리) 400 `VALIDATION_REQUIRED_SELECT` 필드 `until` · 전후 기한 같음. R-10 인수자 4가지 409 `CONFLICT_STATE heir_invalid` · 사업 밖 계정 409 `pick_required` · 개정 다름 409 `CONFLICT_STALE_REVISION`(detail.rev) · 사업 endedAt · rev 그대로 |
| TP4951-07 | R-22 appr.da · appr.final 줄마다 배지가 그 역할 칸(DA · 기관 담당자)의 ‘사전 전체 · 모델 담당’ 두 개뿐 · 나머지 5칸 ‘—’. 회수 줄: model.submit 참고 ‘회수는 신청한 사람만 — 사업 종료 인계 때는 인수자 · DA’ · area.manage 참고 ‘결재 중인 영역은 회수 뒤 (25)’ |
| TP4951-08 | R-16 자체 자료: 사전 DA 단계 문서 → tda 영향 lostDocs에 있고 orphanDocs에 없음(다른 DA 있음), 요구사항관리 모델 DA 단계 문서(RQMS 최종 승인을 두 사람 확인으로 잠시 끔 — 기관 담당자가 없어 409 gaps final) → tda2 영향 lostDocs · orphanDocs 모두에 있음. 감사는 저장 앞뒤로 읽어 **그 저장이 남긴 행만**: 담당 ERP → RQMS · RQMS → ERP, 역할 조회만 → 모델러 · 모델러 → 조회만 |
| TP4951-09 | dbcat.* 98칸(view 42 · collect 42 · source 14)으로 정정 |

- RED 증거: 기대값을 하나씩 틀리게 한 임시 사본(커밋 안 함)으로 9건 모두 실패 확인 — 01 필드 · 02 요청 상태 · 03 `FORBIDDEN_SCOPE`↔`FORBIDDEN` · 04 CSV 범위 문구 · 05 `own_request` · 06 `heir_invalid` · `until` · 07 배지 수 · 08 orphanDocs. 처음 고친 판이 03(범위 = `FORBIDDEN_SCOPE`) · 04(승인 · 반려 = 가드 403) · 08(RQMS 최종 승인 담당 없음 409)에서 실패해 실제 응답과 계약으로 고쳤다.
- 새 fixme 없음. 제품 결함 발견 없음(범위 밖 거부가 `FORBIDDEN_SCOPE`로 나뉘는 것은 계약 model-imports VIEW 오류 그대로).
- 검증: `p4-matrix.spec.ts` 17 통과 · `p4-bypass.spec.ts` 16 통과(둘 다 `--workers=1`, 실패 · 건너뜀 · fixme 0). 제품 코드 · `perm-matrix.json`은 고치지 않았다.
