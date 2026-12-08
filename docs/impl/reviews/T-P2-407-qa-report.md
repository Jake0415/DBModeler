# T-P2-407 완료 보고 — S-07 범위 밖 403 · S-05 ⑨ collab 프로토콜 · F-469 · F-470

## 바꾼 파일 · 커밋 (브랜치 Jake0415/t-p2-407)
- 73fa4e9 — apps/web/test/catalogServer.ts · model-page.test.ts · modelFixtures.ts (F-469 · F-470, 조정자 허용 예외)
- 14f3a71 · 0824a61 — e2e/scenarios/collab-server.ts(새) · s07-scope-403.spec.ts(새) · s05-co-edit.spec.ts(새 — ⑨만) · support.ts(`gapExpect` 도우미 추가, 기존 함수는 그대로)
- `.env`: **바꾸지 않음**. collab은 시험 파일이 띄운다 — COLLAB_HOST=127.0.0.1 · COLLAB_PORT=0 · COLLAB_RPC_PORT=0 · COLLAB_RPC_SECRET_FILE=test-results/ 아래 임시 파일(끌 때 지움). API는 COLLAB_RPC_URL이 없으면 collab RPC를 쓰지 않는데(model-imports.module.ts 12줄), 이 작업은 기존 영역 가져오기 적용을 쓰지 않아서 필요 없다.

## 명령별 결과
| 명령 | 통과 | 실패 | 건너뜀 |
|---|---|---|---|
| npm run typecheck | 통과 | 0 | — |
| npm run lint | 통과(오류 0) | 0 | — |
| VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-page.test.ts | 92 | 0 | 0 |
| (참고) catalogServer를 쓰는 다른 웹 시험 10개 파일 | 404 | 0 | 0 |
| npx playwright test s07-scope-403 · s05-co-edit --workers=1 | 13 | 1 (S-07 판정 — 제품 차이 19건) | 0 |
- 끝 시드 확인(globalTeardown · afterAll 지문): 통과.
- F-469 · F-470 RED → GREEN: 도우미의 판정만 옛 동작으로 되돌리면 4건 실패([F-469] 범위 밖 403 · 모르는 영역 tmod 403 · taud 403, [F-470] 폭 700 미니맵 접힘) → 고친 뒤 92건 모두 통과. 기존 [BH-model-001] 시험(tmod가 모르는 영역 → 첫 영역)은 실제 areaGate에 맞춰 tmodin(기관 전체 조회)으로 바꿨다. tmod는 403이고, 이는 새 [F-469] 시험이 덮는다.

## S-07 단계표
| # | 계정 | 기대(근거) | 실제 | 판정 |
|---|---|---|---|---|
| ① | tadm | 시스템 3 · 영역 3 = 201 | 201 | 통과 |
| ② | tmod | /system?system=SCM → 403, need ‘이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만’ · what ‘공급망’(app.js 990줄) | 403 화면이지만 need · what 없이 서버 문구 ‘시스템 조회하지 않았습니다. 담당 범위 밖의 대상입니다…’ | **실패(결함 D1)** |
| ③ | tmod | /model?area=SCM구매 → need ‘이 시스템 조회 범위(내 담당 시스템)’ · what ‘공급망 모델’(model.html 292 · BH-model-002) | need ‘이 시스템 조회 범위’ · what ‘이 시스템 모델’ | **need 실패(D2)**. what은 관찰(존재 숨김 — s08 선례) |
| ④ | tmod | /ddl · /outputs → 403(ddl.html 87 · outputs.html 98) | 403 · need 일치 · what ‘DDL’ · ‘산출물’ | 통과(what은 관찰) |
| ④ | tmod | /import-excel?area=SCM → 403(app.js 990 공통 판정) | **403으로 바뀌지 않음** — /import-excel?area=… 그대로 | **실패(D3)** |
| ④ | tmod | /import-excel?system=SCM → 403 need · what | 403이지만 need · what 없음(D1과 같은 원인) | **실패(D1)** |
| ⑤ | tmod | API: 영역 · 시스템 · 영역 목록 · DDL · 산출물 · 엑셀 올리기(기존 영역) · 영역 만들기 · 모르는 uuid = 403 FORBIDDEN_SCOPE | 모두 403 FORBIDDEN_SCOPE, SCM 영역은 그대로 1개 · 버전 목록 404 | 통과(버전 목록 = F-457 열림, 관찰) |
| ⑥ | tmod | 볼 수 있는 시스템 = ERP만 | GET /systems = [ERP] · 영역 고르기에 인사관리만 · 시스템 홈 통합ERP | 통과(BH-_shell-080 [시스템 바꾸기]는 구현되지 않아 다른 방법으로 판정) |
| ⑦ | taud | ②~⑤와 같이 403(엑셀 올리기는 model.edit 없음 → FORBIDDEN, 영역 만들기 → FORBIDDEN) | API 모두 기대대로 · 화면은 tmod와 같은 차이 D1 · D2 | **실패(D1 · D2)** |
| ⑧ | taud | ERP /model: ‘조회 전용’ + 툴팁 ‘…모델러 역할만… · 지금 역할: 감리’(model.html 2874) · 도구 숨김(norole, model.css 280) · 쓰기 API 403 FORBIDDEN detail.perm model.edit | 배지 · 도구 숨김 · API는 기대대로. 툴팁은 ‘모델러 · 업무 담당자 역할만’ | **툴팁 실패(D4)** · import-excel 영역 목록은 화면에 없음(역할 없음이라 숨김 — BH-021 칸은 확인 못 함, 관찰) |
| ⑨ | tda2 | SCM · ERP 모델 200 · 열림 · 조회 전용 · 모르는 uuid 404 | 열림 · 조회 전용 · 404 NOT_FOUND | 통과(툴팁 D4만 실패) |
| ⑩ | tda2 | ERP 영역 만들기 403 FORBIDDEN_SCOPE · RQMS 201 · ERP [+ 업무 영역] aria-disabled + ‘내 담당 시스템에 통합ERP가 없어…’(system.html 135 · josa) | 403 · 201 · 흐리게 맞음. 문구는 ‘통합ERP이(가)’ | **문구 실패(D5)** |
| ⑪ | tmod · taud · tmodin | tmod → SCM 문서 거부 · taud 연결 + 쓰기 read-only · 서버본 그대로 · tmodin 쓰기 ACK | 거부 사유 ‘not-found’ · taud readOnly · reject read-only · ACK 0 · 서버본 그대로 · tmodin ACK · 반영 | 통과 |
| ⑫ | tmodin | SCM 조회 200 · 열림 · #ban-view ‘내 담당 시스템(통합ERP)에 공급망이 없습니다.’ · 도구 흐리게 · 엑셀 403 FORBIDDEN_SCOPE · WS read-only | 모두 맞음. 띠만 ‘내 담당 시스템(ERP)…’(이름 대신 코드) | **띠 실패(D6)** |

⑪ 기대 바로잡음: 지시서에는 거부 사유가 ‘forbidden’이라고 되어 있지만, 계약 packages/model-doc/src/protocol.ts 21~31줄 DenyReason에는 ‘forbidden’이 없다. 조회 범위 밖은 ‘not-found’(존재 숨김 §13.2)로 정해져 있어 계약대로 판정했다.

## S-05
- ⑨(프로토콜) **통과**: tmod · tmodin이 같은 문서에 서로 다른 엔터티를 동시에 써서 둘 다 ACK를 받았고 거부는 0이다. 두 클라이언트가 같은 상태로 수렴했고, 다시 연결해 읽으면 두 엔터티가 한 번씩 있다. tview는 readOnly이고 쓰기는 reject read-only · ACK 0 · 서버본 그대로다. modelVersionsGetSnapshot은 404라 F-457 열림(602)으로 관찰만 했고, 서버본은 새 연결로 다시 읽어 판정했다.
- ①~⑧ **배정 단계로 미룸**: 406w가 아직 main에 없다(collabPort.ts 279줄 offlinePort). s05-co-edit.spec.ts에는 ⑨만 있고, 407b가 같은 파일에 ①~⑧을 더한다.

## 계정 대조표
| 계정 | SCM 화면 | SCM API | SCM WS | ERP 화면 | ERP API(쓰기) | ERP WS |
|---|---|---|---|---|---|---|
| tmod(외주 · ERP) | 403 | 403 FORBIDDEN_SCOPE(모르는 uuid도 403) | 거부 not-found | (편집 가능 — 이 파일 범위 밖) | — | (S-05 ⑨ ACK) |
| taud(감리 · ERP) | 403 | 403 FORBIDDEN_SCOPE / 쓰기 FORBIDDEN | — | 조회 전용 · 도구 숨김 · 툴팁 D4 | 403 FORBIDDEN(model.edit) | 연결 · reject read-only |
| tda2(DA · RQMS) | 열림 · 조회 전용 | 200 / 영역 만들기 ERP 403 FORBIDDEN_SCOPE · RQMS 201 | — | 열림 · 조회 전용 · 툴팁 D4 | — | — |
| tmodin(내부 · ERP) | 열림 · 조회 전용 · 담당 밖 띠 D6 | 200 · 엑셀 403 FORBIDDEN_SCOPE | 연결 · reject read-only | — | — | 쓰기 ACK |
| tview(역할 없음) | — | — | — | — | — | (S-05 ⑨) reject read-only |

## 제품 결함(웹 — 시험은 실패 그대로 둠)
- **D1** /system?system=<범위 밖> · /import-excel?system=<범위 밖>이 need · what 없는 403이다. 재현: tmod로 /system?system=SCM을 연다. 기대(app.js 990줄): need ‘이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만’ · what ‘공급망’. 실제: ‘시스템 조회하지 않았습니다. 담당 범위 밖의 대상입니다…’ 문구. 원인 추정: CatalogFail → authRedirect에 forbidden 인자가 없다.
- **D2** /model 범위 밖 need가 ‘이 시스템 조회 범위’다. 기대(model.html 292 · BH-model-002): ‘이 시스템 조회 범위(내 담당 시스템)’. 원인 추정: AreaHead NEED_VIEW를 같이 쓴다.
- **D3** /import-excel?area=<범위 밖 영역>이 403으로 바뀌지 않는다. 기대(app.js 990): 403. 데이터는 API가 막으므로 새지 않는다.
- **D4** 조회 전용 툴팁이 ‘모델 편집은 모델러 · 업무 담당자 역할만…’이다. 목업 model.html 2874 · BH-model-037은 ‘모델러 역할만’. 다만 PERMS model.edit = modeler · biz라 **목업 문구가 낡았을 가능성이 있어 UX 판단이 필요**하다. 역할 구분자(‘ · ’ vs ‘, ’)와 역할 없음 표기(‘없음’ vs ‘조회만’)도 목업과 다르다(이번 계정에서는 드러나지 않음).
- **D5** [+ 업무 영역] 이유 문구가 ‘통합ERP이(가)’다. 목업 system.html 135는 josa → ‘통합ERP가’.
- **D6** 담당 밖 띠가 ‘내 담당 시스템(ERP)’로 코드를 보인다. 목업 model.html 2876은 sysNames → ‘통합ERP’.
- 관찰(결함 아님 · s08 선례): 범위 밖 영역 403의 what에 시스템 이름이 없다(‘이 시스템 모델’ · ‘DDL’ · ‘산출물’). 목업은 ‘<시스템> X’이지만 존재 숨김과 충돌해 계약이 없다.

## 추적 ID
- 덮음: S-07 ①~⑫ · S-05 ⑨ · BH-model-002(need 실패) · BH-model-037(툴팁 실패) · BH-ddl-001 · BH-outputs-001 · BH-_shell-080(대체 판정) · F-469 · F-470 · F-391(시나리오 몫만).
- 못 덮음: S-05 ①~⑧ · BH-model-029 · 038 · 118 · 145 · 146 · 216 · 243(406w 대기 → 407b) · F-503 · F-504 · F-517 확인(406w 대기) · BH-import-excel-021(taud는 영역 목록이 숨김이라 칸 없음 — 편집 역할은 있으나 범위 밖인 계정으로 다시 봐야 하며, s15 단계 10 tmodin이 부분적으로 덮음) · 결재 문서 범위 밖(604 몫) · 표준 맞추기 화면(504) · 권한 회수 실시간(706/후속) · modelVersions API(F-457 · 602).
- F-391: collab 면 surface-map(e2e/rbac)은 **권한 감사 몫으로 남김**(열린 채).

## 그 밖
- collab 정식화(playwright webServer · worktree-env 포트 배정)는 조정자 추천 2대로 G6 전 도구 작업이 필요하다.
- serial 파일에서 소프트 실패 하나가 뒤 단계를 모두 ‘did not run’으로 만들어서, support.ts에 `gapExpect`(차이를 모아 파일 끝 판정 시험이 실패 — noteGap과 같은 방식)를 더했다.
- 스크린샷: test-results/s407/*.png(커밋 안 함). 목업 기준 PNG와 픽셀 대조는 하지 않았다.
- 서버 · collab · 브라우저: 모두 꺼짐 확인.
