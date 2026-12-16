# T-P5-951 P5 권한 감사 보고

- 작업: task_6cec1301d0c3 · 모델: claude-opus-5-5 · medium · 회차: 처음 · 브랜치: `Jake0415/t-p5-951`(main faf4f81d — 407 · 409 · 411 병합 포함, 408 없음)
- 수정 1(opus-5-5 · medium): 리뷰 1 높음 6건(TP5951-01 ~ 06)을 `p5-bypass.spec.ts`에서 보강 — 아래 ‘수정 1’ 절. 새 발견 P5A-4(낮음 — 계약과 다른 응답 코드).
- 결론: **기준표 P5 칸 210칸을 실제 API로 돌려 모두 일치**했다. 109줄 항목을 우회 시도로 확인했고 **치명 · 높음 발견 없음**. 낮음 4건(아래) — P5A-2(D-175 · T-P5-412 전 예상 실패)와 P5A-4는 재현 시험이 기본 설정에서 실패한 채로 남아 있다.

## 기준표 칸 — `p5-matrix.spec.ts`

| 권한 | 칸 | 대표 요청(계약 x-perm이 그 권한 하나) | 결과 |
|---|---|---|---|
| dbcat.view | 42 | 원천 목록 · 판 테이블 · 가져오기 후보(대상 시스템마다 그 시스템의 원천 · 판) | 일치 |
| dbcat.collect | 42 | 추출 SQL 받기 · 정상 CSV 미리보기(허용 201 — 저장 안 하는 임시 자료) | 일치 |
| dbcat.import | 42 | 가져오기 미리보기(허용 = 400 `VALIDATION_REQUIRED_INPUT areaId`, 거부 = 403 `DBCAT_IMPORT_FORBIDDEN`) | 일치 |
| dbcat.source | 14 | 원천 만들기 · 바꾸기 · 수집 중지(허용 = 입력 오류 · 낡은 rev 409) | 일치 |
| dbcat.archive | 14 | 보관 원천 목록(거부 = 403 `DBCAT_ARCHIVE_FORBIDDEN`) | 일치 |
| settings(P5 API) | 14 | 시스템 관리 목록 · 예약 코드 · 시스템 컬럼 후보 · 세트 저장 · 추가 · 빼기 · 복원 | 일치 |
| model.edit(P5 API) | 42 | DDL 가져오기 `POST /systems/{code}/model-imports/ddl`(허용 = 400 `VALIDATION_REQUIRED_INPUT sql`) | 일치 |
| 합계 | **210** | 요청: 허용 151 · 거부 233 · 세션 없음(중지 · 기한 지남) 64 · 임시 비밀번호 바꾸기 전 32 | **일치 210 · 불일치 0 · 미실행 0** |

- 대상 ‘-’ 칸은 그 계정의 담당 시스템(없거나 ‘전체’면 ERP)으로 보냈다. 거부 이유 role = `FORBIDDEN`, scope = `FORBIDDEN_SCOPE`(가져오기 · 보관은 계약 코드). 허용 칸은 가드 뒤 입력 검사에서만 나오는 코드 · 필드로 단언(경로 없음 · 가드 막힘과 구별), 쓰기는 빈 본문 · 낡은 If-Match라 끝에 원천 rev · 시스템 컬럼 세트 rev가 그대로인지 다시 읽는다.
- 화면: tview = ‘DB 카탈로그를 볼 권한이 없습니다’ · 카탈로그 판 없음, tmod = [원천 관리] 없음, tadm = 있음.
- `surface-map.json`: dbcat.view · collect · source를 채우고 dbcat.import · archive 칸을 더했다(모두 spec = p5-matrix). 연결표 시험이 대표 API의 x-perm을 확인한다.

## 109줄 항목 — `p5-bypass.spec.ts`

| 항목 | 시도한 우회 | 결과 |
|---|---|---|
| dbcat.view | tview가 요약 · 원천 · 산출물 · 판 목록 · 테이블 · 후보 · 준수 · 영역 요약 8곳 403 `FORBIDDEN` / tmod · taud가 RQMS 같은 8곳 403 `FORBIDDEN_SCOPE` / 가져오기 후보 응답(tmod · tbiz · taud)에 같은 시스템 업무 영역 A · B · C의 id · 이름 없음(F-1665) | 막힘 |
| collect(CAT-10) | town · taud · tbiz · tview 정상 CSV 미리보기 403 · tda2 → ERP · tda → RQMS 403 `FORBIDDEN_SCOPE` · tadm 미리보기를 tmod가 읽기 · 저장 · 버리기 · tda2의 RQMS 미리보기로 ERP 원천 저장 403 `FORBIDDEN_SCOPE` · tmod가 남의 다른 원천 미리보기로 저장 — 판 수 그대로 | 막힘 |
| source | tda · tmod · tmulti · town · taud 원천 만들기 · 바꾸기 · 제외 규칙 · 수집 중지 · 다시 사용 403 — 원천 그대로 / Admin이 수집 중지하면 담당 모델러 미리보기 409 `DBCAT_WRITE_LOCKED` | 막힘 |
| 시스템 상태(R-14) · CAT-9 · 보관 | 사용 중지 시스템: Admin 미리보기 · 원천 만들기 409 `DBCAT_WRITE_LOCKED`, 담당 밖 모델러 403 / 원천을 둔 채 영구 삭제한 코드 예약 해제 409 / 보관 판 · 테이블은 tadm · taud만, tmod · tda · town · tview 403 `DBCAT_ARCHIVE_FORBIDDEN` · 일반 판 주소로도 안 열림 | 막힘 |
| dbcat.import(C3) | tda · town · taud · tadm 403 `DBCAT_IMPORT_FORBIDDEN` · tmod가 RQMS 담당자의 유효한 RQMS 계획(편집 가능 영역 R2)으로 실행 403 · R2 그대로 · ERP 판 → RQMS 영역 `DBCAT_AREA_MISMATCH`(field areaId) · 실행 API도 막힘 · 결재 중 영역 409 `LOCK_HELD` | 막힘 |
| DDL 가져오기 | tda · town · taud · tview · tadm 403 · tmod → RQMS 403 `FORBIDDEN_SCOPE` · ERP 경로로 RQMS 영역 지정 막힘 · tmodin → RQMS 새 영역 403 · 결재 중 영역 409 `LOCK_HELD` · 확정본 영역 409 `CONFLICT_STATE` | 막힘 |
| 영역 이동 | tview · taud · tda · town 이동 계획 403 · taud · tda 이동 403 · 계획 대상에 RQMS 영역 id · 이름 없음 · tmod → RQMS 영역 막힘 · 결재 중 대상 = 계획 reason review · 409 `LOCK_HELD` · 확정본 대상 = 계획 reason confirmed · 409 `CONFLICT_STATE confirmed` · 엔터티는 원본에 그대로 | 막힘 |
| 참조(같은 시스템) | 참조 후보에 RQMS 영역 id · 이름 없음 · tmod가 RQMS 영역 후보 403 / **공동 편집으로 다른 시스템 참조 사본 직접 넣기 → 기본 설정에서 저장됨(P5A-2)** | 후보 막힘 · 직접 넣기 낮음 발견 |
| 시스템 컬럼 세트 | 추가 · 빼기 · 복원(systemLifeRestoreColumn)을 settings 없는 계정 403 · If-Match 없이 400 · 낡은 rev 409 `CONFLICT_STALE_REVISION` — 거부 뒤 세트 그대로 / 감사 세 행 모두 실행자 tadm, 거부 시도 행 없음 | 막힘 |
| 라이브러리 | tview · taud · tda · town 등록 · 해제 403 · tmod RQMS 영역 등록 · RQMS 라이브러리 목록 403 `FORBIDDEN_SCOPE` · 결재 중 영역 등록 409 `LOCK_HELD` · ERP 라이브러리에 RQMS 영역 이름 없음 | 막힘 |
| 보안 속성 직접 지정(D-174) | taud · tview · tda가 공동 편집으로 sec 바꾸기 — 읽기 전용 접속 또는 접속 거부 · 저장 ACK 0 · 서버 작업본 sec 없음 · 감사 행 없음 / tmod가 바꾸면 저장 + 감사 ‘보안 속성 직접 지정’ 한 행(실행자 tmod · 사유) | 막힘 · 확인 |
| 계정 삭제 · 인증 방식 | tda · tmod · town · taud · tview 삭제 · 삭제 확인 · 인증 방식 변경 403 · 자기 삭제 · 자기 인증 방식 403 `FORBIDDEN_SELF_ROLE_CHANGE` · 이력 있는 tmod 409 `has_history` · 사유 없이 인증 방식 400 · 확인 ID 틀림 400 · 지운 감사 실행자 tadm · 지운 ID 재등록 막힘 | 막힘 |
| 위험 조합 사유(F-1496) | 사유 없이 DA+기관 담당자 400 `VALIDATION_REQUIRED_INPUT riskyWhy` · 역할 그대로 / 사유 주면 200 확인 대기(pendingRoles owner) · 확인 요청 why에 ‘위험한 겸임’ + 사유 · 확인 전 역할 그대로 | 확인(F-1496 닫을 수 있음) |
| 새는 곳 | RQMS 신청자에게 R 결재 알림 2건이 생김을 먼저 확인 → 감리(ERP) 감사 로그 · 모델러 알림 · ERP 카탈로그 산출물에 RQMS 영역 이름 · 결재 번호 · 시스템 코드 없음(위 후보 · 이동 계획 · 라이브러리 · 참조 후보 포함) | 새지 않음 |

## 발견

| # | 심각도 | 내용 | 재현 | 자리 |
|---|---|---|---|---|
| P5A-1 | 낮음 | 미리보기 올리기에서 **파일 검사가 범위 판정보다 먼저**라, 담당 밖 계정이 틀린 파일을 올리면 403이 아니라 400 `DBCAT_FILE_TYPE`이 나온다. 정상 파일은 403 `FORBIDDEN_SCOPE`로 막히고 미리보기 · 판은 만들어지지 않는다(쓰기 우회 없음 — 응답 코드 순서만) | tda2(RQMS 담당) `POST /api/v1/dbcat/sources/SRC-ERP-OP/previews` multipart `rbac.bin` → 400 DBCAT_FILE_TYPE | `apps/api/src/dbcat/dbcat.controller.ts:234`(가드 `DbcatUploadReceiver`가 `IdempotencyScope`의 `assertCollectScope`보다 먼저 파일을 읽음) |
| P5A-2 | 낮음 | 공동 편집으로 **다른 시스템(RQMS) 원본을 가리키는 참조 사본**(`ref.area` = RQMS 영역)을 직접 넣으면 기본 설정(`COLLAB_CHECK_NEW_REFS` 꺼짐)에서 저장된다(ACK 1 · 거부 0). 사본 내용은 클라이언트가 넣은 것이고, 원본 새 판 갱신은 collab이 원본 시스템 view 권한을 다시 보므로(store.refSources canView) 다른 시스템 내용을 읽어 오지는 못한다. `COLLAB_CHECK_NEW_REFS=1`로 같은 시험을 돌리면 거부 1 · 저장 안 됨(15 통과) | `p5-bypass.spec.ts` ‘[발견 P5A-2 · P5A-4]’ — tmod가 영역 A 문서에 RQMS 확정본 R의 엔터티를 원본 내용 그대로 `importRefCopies`(수정 1: 실제 확정 원본 — 기본 설정에서 거부 0 · ACK 1 · 저장됨) | `apps/collab/src/doc-ctl.ts:489`(newRefs 판정이 설정에 묶임) · `apps/collab/src/config.ts:137` — D-174 · F-1699(P6 설정 검토)와 같은 뿌리 |
| P5A-4 | 낮음 | 판 저장에서 **같은 계정이 만든 다른 원천의 미리보기**를 보내면 계약(dbcatSaveSnapshot ‘미리보기의 원천 · 지문이 지금 원천과 같아야 한다 — 다르면 409 DBCAT_PREVIEW_CHANGED’)과 달리 404 `NOT_FOUND`가 나온다. 판은 만들어지지 않고 미리보기도 그대로라 쓰기 우회는 없다(응답 코드 · 화면 안내만 다름) | tadm이 `POST /dbcat/sources/<RQMS 원천>/previews`(정상 CSV) → 그 id · fingerprint로 `POST /dbcat/sources/<ERP 원천>/snapshots` → 404 NOT_FOUND. `p5-bypass.spec.ts` 마지막 시험 ‘[발견 P5A-2 · P5A-4]’ | `apps/api/src/dbcat/dbcat-collect.service.ts:282`(`if (p.sourceId !== r.id) throw notFound()`이 지문 비교보다 먼저) — 계약 쪽을 404로 고칠지 구현을 409로 고칠지 조정자 판단 |
| P5A-3 | 낮음 | 계정 삭제의 ‘이력’(UserHistory: 결재 문서 · 엑셀 묶음 · 업무 감사 · 후보)에 **모델 편집(공동 편집 저장 · 변경 묶음)이 없다** — 모델만 편집한 계정은 deletable true로 지울 수 있다(권한 우회는 아님 · 지운 ID는 영구 예약). D-159 ‘이력 없는 계정만’의 뜻에 모델 편집을 넣을지는 조정자 판단 | tmodin이 영역 A에 엔터티를 더한 뒤 `GET /api/v1/users/tmodin/delete-check` → `{deletable:true, history:{docs:0,batches:0,audits:0,cands:0}}` | `apps/api/src/iam/users.service.ts:453` · 계약 `UserHistory` |

참고(발견 아님): `PUT /system-columns`는 빈 본문이면 If-Match보다 본문 검사가 먼저(400 `VALIDATION_MALFORMED`) — 계약 설명 ‘If-Match가 먼저’는 세트 값을 정하는 정상 본문 기준이라 어긋나지 않는다.

## 미실행 · 남은 것

- 없음(기준표 210칸 · 109줄 항목 모두 실행). 화면 표시 세부(흐리게 + 이유 문구 · 숨김)는 역할 시나리오 s22 · s29와 behaviors가 덮고, 여기서는 대표 화면(볼 권한 없음 · 원천 관리 숨김)과 API 우회만 봤다.

## 검증(모두 `npx playwright test <파일> --workers=1`, 이 worktree DB — 파일 하나씩)

| 파일 | 결과 |
|---|---|
| `p5-matrix.spec.ts` | 16 통과 · 실패 0 · 건너뜀 0(칸 210 — 요청 허용 151 · 거부 233 · 세션 없음 64 · 임시 비밀번호 32) |
| `p5-bypass.spec.ts` | 처음: 14 통과 · 1 실패(P5A-2). **수정 1: 14 통과 · 1 실패(마지막 ‘[발견 P5A-2 · P5A-4]’ — 예상 실패 두 가지) · 건너뜀 0 · 실행 안 됨 0** |
| `permissions.spec.ts` | 29 통과 |
| `collab-permissions.spec.ts` | 30 통과 |
| `standard-content-audit.spec.ts` | 10 통과 |
| `p3-matrix.spec.ts` | 31 통과(첫 실행 1 실패 → 아래 고침 뒤) |
| `p3-approvals.spec.ts` | 16 통과 |
| `p3-bypass.spec.ts` | 18 통과 |
| `p4-matrix.spec.ts` | 18 통과 |
| `p4-bypass.spec.ts` | 18 통과(첫 실행 2 실패 → 아래 고침 뒤) |

- 앞 단계 시험 2개는 **P5에서 의도적으로 바뀐 계약** 때문에 낡아 실패해서 계약에 맞췄다(단언을 약하게 하지 않음): ① `p3-matrix` ‘권한 없는 계정 403’ 훑기 — dbcat.import operation의 역할 거부 코드는 `DBCAT_IMPORT_FORBIDDEN`, dbcat.archive는 `DBCAT_ARCHIVE_FORBIDDEN`(계약 x-errors · 59건) ② `p4-bypass` R-03 두 곳 — 위험한 겸임(DA + 기관 담당자) 저장에 `riskyWhy`가 필수가 됨(F-1496). 사유 없이 400은 p5-bypass가 단언한다.
- RED 증거: `p5-matrix` 첫 실행에서 기대값(코드 · 필드)이 실제 계약과 다른 13개 시험이 실패했고, 계약 설명 · 응답으로 고친 뒤 통과. 그때 P5A-1(범위 밖 계정이 틀린 파일로 400)을 찾아 정상 CSV로 판정하게 바꿨다. `p5-bypass` 첫 실행들에서 시험 자료 문제(업무 영역 있는 시스템은 사용 중지 불가 · 시스템 컬럼 추가 req 필수 · 낡은 rev를 -1로 만들면 형식 오류)를 고쳤다. P5A-2 시험은 설정을 켜면 통과 · 끄면 실패해 판정이 실제 동작을 가른다.
- 두 새 파일 `tsc --strict --noEmit` 0 오류(e2e는 npm typecheck · lint 대상 밖 — eslint는 ignore). `trace:test` · `test:record`는 하지 않음. 제품 코드 · `perm-matrix.json`은 고치지 않았다.

## 수정 1 — 리뷰 1 높음 6건(`p5-bypass.spec.ts`)

준비(beforeAll)를 늘렸다: 판의 DB에만 있는 테이블 두 개를 후보 API로 고르고(dup · ex), 영역 B에 dup과 물리명이 같은 엔터티를 넣어 **결재 중**으로, C의 엔터티를 **라이브러리에 등록한 뒤 확정**, RQMS 담당 모델러 · 기관 담당자(Admin API — 기관 담당자는 town 확인)를 만들어 **R을 확정**(DA tda2). 모두 API · 공동 편집으로 만들고 DB 직접 insert는 없다.

| 지적 | 고친 곳 | 단언 | 결과 |
|---|---|---|---|
| TP5951-01 C3 실행 | ‘dbcat.import(C3)’ | 실제 판 테이블(ex)로 tmod 계획(추가 · sig 64자 · rev) → 같은 계획으로 실행: tda · town · taud · tadm 403 `DBCAT_IMPORT_FORBIDDEN`, tmod RQMS 판 → R 403 `DBCAT_IMPORT_FORBIDDEN`, tmod ERP 판 → R 422 `DBCAT_AREA_MISMATCH`(field areaId — 미리보기도 422로 좁힘) / 거부 뒤 A 버전 · rev 그대로 · A · R에 그 테이블 엔터티 없음 / 같은 계획으로 tmod 실행 → A에 엔터티(계획이 유효했음) | 통과 |
| TP5951-02 비노출 | ‘dbcat.view’ · ‘새는 곳’ | F-1665: tmod에게 B 작업본에 그 엔터티가 보이고 미리보기 판정 = 건너뜀 + 이유에 B 이름 → 후보(tmod · tbiz · taud)에서 그 테이블 빠짐 · ex는 남음 · 영역 A · B · C id · 이름 · 결재 사본(엔터티 id · 이름) · 결재 제목 없음. 새는 곳: tadm 감사 로그에 R 영역 이름 · RQMS 원천 · R 결재 제목이 있음을 먼저 확인 → 감리(ERP) 감사 로그 · tmod 알림 · ERP 산출물에 R 영역 id · 이름 · RQMS 원천 · 판 id · R 결재 제목 · R 엔터티 id · 이름 없음, 감리 감사 행 중 ‘RQMS’가 실린 행 0, ERP 산출물에 ‘RQMS’ 없음 | 통과(알림은 아래 남은 것) |
| TP5951-03 라이브러리 가져오기 | ‘라이브러리 등록 · 해제’ | 라이브러리 목록에 등록된 확정 원본 EC → C 확정본에서 읽은 원본 그대로 taud · tview · tda가 공동 편집 참조 가져오기(model-doc importRefCopies) → 읽기 전용 또는 접속 거부 · 저장 ACK 0, A에 EC 참조 사본 없음(거부 알림 수는 단언하지 않음 — 수정 2에서 문구를 맞춤, F-1708) | 통과 |
| TP5951-04 P5A-2 | 마지막 ‘[발견 P5A-2 · P5A-4]’ | ① 같은 시스템 확정 원본(C의 EC) 참조 → 거부 0 · ACK · 서버 작업본 ref {area C · EC · 확정 판} ② RQMS 확정 원본(R의 ER — 원본 내용 그대로) 참조 → 거부 있음 · ACK 0 · 사본 엔터티 자체가 없음(ref만 떼고 저장해도 실패) | ① 통과 · **② 실패(예상 — D-175 · T-P5-412 전)**: 거부 0 · ACK 1 · ref 그대로 저장 |
| TP5951-05 F-1496 감사 | ‘위험 조합 사유’ | 사유가 실린 확인 요청(번호)을 찾아 그 감사 행: 정확히 한 행 = act ‘관리 변경 확인 요청’ · 실행자 tadm · 대상 ‘<번호> 역할 부여 — 시험 DA2: …’ · why ‘… · 위험한 겸임: <문구> — <사유>’ | 통과 |
| TP5951-06 미리보기 | ‘dbcat.collect’ · 마지막 시험 | 남(tadm)의 같은 원천 미리보기를 tmod(수집 권한 있음)가 읽기 · 저장 · 버리기 → 모두 404 `NOT_FOUND`, tadm에게는 그대로 200 / 원천 불일치는 소유자 검사와 떼어 tadm 자기 RQMS 미리보기로 ERP 원천 저장 → 계약 409 `DBCAT_PREVIEW_CHANGED` | 소유자 통과 · **원천 불일치 실패(P5A-4 — 404 NOT_FOUND)**, 판 수 · 미리보기 그대로는 통과 |

- 순차 실행이라 실패한 시험 뒤는 돌지 않는다 — 기본 설정에서 실패하는 두 [발견]은 맨 끝 한 시험에 soft 단언으로 모아 둘 다 판정되게 했다.
- (수정 1 당시) 알림 — tda2 · tmod 알림 목록이 비어 공허한 확인이었다. 원인과 고침은 아래 ‘수정 2’.
- 중간 07 · 08(F-1707 · F-1708)은 이번에 손대지 않았다.
- 자체 검사 시도: E2E 5회(처음 실행 3회 한도를 넘김 — 시험 자료 · 순차 실행 문제 2회, 알림 worker 확인 2회). 약 40분.

## 수정 2 — 재리뷰 1 높음 2건(`p5-bypass.spec.ts`)

| 지적 | 고친 곳 | 단언 | 결과 |
|---|---|---|---|
| TP5951-01 C3 담당 밖 실행 | 준비 · ‘dbcat.import(C3)’ | 준비에서 편집 가능한 RQMS 영역 R2를 더 만든다. RQMS 담당 모델러(RQ.mod)가 RQMS 판의 같은 테이블(후보 API로 키를 찾음)을 R2로 미리보기 → 계획(추가 · sig 64자 · rev) → **그 계획 그대로** tmod 실행 403 `DBCAT_IMPORT_FORBIDDEN` · R2 버전 · rev 그대로 · R2에 엔터티 없음 → 같은 계획으로 RQ.mod 실행 성공 · R2에 엔터티(본문 · 서명이 유효했음) | 통과 |
| TP5951-02 결재 알림 비노출 | ‘새는 곳’ | 시험 안에서 worker를 띄운다(`startImportWorker`, 끝나면 `stopImportWorkerAndWait`). 권한 있는 쪽: R 신청자 RQ.mod의 알림에 `<R 결재 번호> DA 승인됨. 최종 승인 대기` · `<번호> 최종 승인. v<판> 확정본` 정확히 2건 · 본문 = R 결재 제목. 제한 쪽: tmod 알림에 R 영역 id · 이름 · 원천 · 판 · **결재 번호** · 결재 제목 · 사본 id · 이름 없음 + **‘RQMS’ 시스템 코드 없음** | 통과(실제 알림 2건 확인 — RQ.mod `REQ-2026-0003` 2건, tmod에는 자기 C 결재 `REQ-2026-0002` 2건만) |
| 낮음(F-1708) | 위 표 | 라이브러리 · 보안 속성 행의 ‘거부 알림 1’을 실제 단언(읽기 전용 또는 접속 거부 · ACK 0 · 사본 · 값 없음)에 맞춤 | 문서 |

- 수정 1에서 알림이 0건이었던 원인: ① Playwright webServer에는 worker가 없다(알림은 worker의 outbox `appr.notify` 처리기가 만든다 — `apps/worker/src/jobs/index.ts:128` · `apps/worker/src/notify/handlers.ts:47`). ② 차례 알림(DA tda2가 받는 것)은 **전달 때 문서가 이미 그 단계가 아니면 만들지 않는다**(`packages/rules/src/notify.ts:115` · `:124`) — R은 준비에서 끝까지 승인된 뒤에 worker가 outbox를 읽으므로 tda2에게는 끝내 0건이다(제품 결함 아님 — 지난 차례를 알리지 않는 사양). 그래서 신청자 결과 알림(`res`)으로 권한 있는 쪽을 확인한다.
- `p5-bypass.spec.ts` 실행(`--workers=1`, 여유 메모리 6.3GB): **14 통과 · 1 실패 · 건너뜀 0**. 실패 = 마지막 ‘[발견 P5A-2 · P5A-4]’ — 예상 실패 두 가지(P5A-2 ② 다른 시스템 참조 저장: 거부 0 · ACK 1 — T-P5-412 병합 전, P5A-4 원천 불일치 404 `NOT_FOUND` — T-P5-413 병합 전).
- `npm run typecheck` 통과 · `npm run lint` 통과(e2e는 두 검사 대상 밖). 자체 검사 E2E 1회 · 약 10분.

## 바꾼 파일

새 파일 `e2e/rbac/p5-matrix.spec.ts` · `p5-bypass.spec.ts` · 이 보고, `surface-map.json`(dbcat 다섯 권한), `p3-matrix.spec.ts` · `p4-bypass.spec.ts`(위 계약 맞춤).

## 조정자에게

- F-1496(감사 몫): 서버가 사유를 받고(없으면 400) 확인 요청 why에 싣는 것을 확인 — 닫을 수 있다.
- P5A-2: D-174 · F-1699(P6 `COLLAB_CHECK_NEW_REFS` 기본값 검토)에 묶을지, 같은 시스템 판정만이라도 설정과 상관없이 서버가 하게 할지 판단 필요. 재현 시험은 기본 설정에서 실패로 남겨 두었다(관문 전에 처리 방향 결정 필요).
- P5A-1 · P5A-3: 낮음 — followups 후보.
