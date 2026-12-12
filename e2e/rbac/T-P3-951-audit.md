# T-P3-951 P3 권한 감사 보고

- 작업: task_df715132adb4 · 모델: claude-opus-5-5 · medium · 회차: 처음 · 브랜치: `Jake0415/t-p3-703`
- 결론: **기준표 칸은 돌린 것이 모두 일치**하고 앞 단계 회귀도 통과했다. 그러나 기준표 밖 우회에서 **치명 1 · 높음 1**을 찾았다(재현 시험 2건은 고칠 때까지 실패로 둠).

## 발견

| # | 심각도 | 내용 | 재현 | 자리 |
|---|---|---|---|---|
| A-1 | **치명**(남의 자료 읽기 + 쓰기) | 외주 모델러가 **볼 수 없는 다른 시스템 전용 코드**를 ID만으로 변경 · 사용 중지 · 삭제 신청할 수 있다. 신청이 201로 만들어지고 응답 `items[0].before`에 저장된 **이름 · 약어 · 설명**이 나온다(코드값은 나오지 않음). ID가 `C-O001`처럼 차례대로라 짐작할 수 있다. 신청이 그 코드를 예약해 원래 담당의 신청도 막힌다(같은 코드 두 번째 신청 409 확인) | tmod(외주 · 통합ERP): `GET /dictionary/code/C-O001` → 404인데 `POST /approvals { items: [{ kind: code, op: change, itemId: C-O001, itemVer: 1, name: '짐작', … }] }` → 201 | `apps/api/src/approvals/approvals.service.ts` createDict — 원본을 읽을 때 `hiddenCodeSystems`(`dict/code-groups.ts:20`)를 보지 않음 |
| A-2 | **높음**(보기 권한으로 남의 자료 쓰기 — 계약대로라 치명으로 올릴지는 조정자) | `excel.viewall`(다른 사람의 묶음 **보기**)만으로 DA가 남의 업로드 묶음의 **열 매핑을 저장**할 수 있다. 저장된 행이 지워지고 다시 읽혀 본인이 고친 값이 사라진다. 같은 묶음의 고치기 · 신청 · 취소 등 다른 쓰기는 모두 404로 막힌다 | tda: 남의 묶음에 `PUT /dict-batches/{id}/mapping { overrides: {} }` → 202, 본인이 고친 설명이 파일 값으로 돌아감 | `dict-batch.service.ts` updateMapping의 `batchFor(…, 'view', true)` → `'own'`. 계약 설명(`dict-batch-contract.ts:1810`)도 ‘자기 묶음’으로 — **계약 담당 필요** |

재현 시험: `p3-bypass.spec.ts` 끝의 `[발견]` 2건. 그 밖의 권한 우회 시도는 모두 막혔다.

## 기준표 칸

| | 칸 수 | 결과 |
|---|---|---|
| `p3-matrix.spec.ts`(API) | 504 | 일치 504 · 불일치 0(권한마다 대표 API 1 ~ 6개, 요청 586건 + 세션 없음 72건) |
| `p3-approvals.spec.ts`(결재 문서) | 168 | 일치 167 · 불일치 0 · **미실행 1** |
| `permissions.spec.ts`(기존) | 28 | 일치 |
| 비운 칸 | 126 | 미실행 — area.manage 14(P4, API 없음) · dbcat.* 98(P5) · admin.confirm 14(P4) |
| 합계 | 826 | 실행 699 · 미실행 127 |

- 미실행 1 = tmodin · appr.viewall · 끝난 요구사항관리 문서: 시험 계정 가운데 그 문서를 신청할 수 있는 사람이 tmodin뿐이라 신청자 자격으로 보인다.
- 결재 행위(acts) 112칸 일치. 단 `biz · final:model:RQMS` 28칸은 **거부만 확인**했다 — 요구사항관리를 맡은 기관 담당자가 시험 계정에 없어 최종 승인을 끈 문서로 돌렸으므로, 막힌 이유가 ‘권한’이 아니라 ‘없는 단계’인 경우가 섞인다.
- 결재 칸의 ‘허용’은 `actions.approve = true`(서버가 승인과 같은 함수로 판정)로 봤다. 거부는 실제 승인 요청(403 · 볼 수 없는 문서 404).
- 대상 없음(`-`) 칸은 그 계정의 첫 담당 시스템으로 보냈다.
- **화면**은 15권한만 봤다(계정 한둘씩). area.info · model.submit · out.export · cand.decide · dict.purge · excel.viewall · type.std · appr.*는 API만 봤다.

## 훑기(계약의 모든 operation)

- 로그인 없음 → 401(공개 2개 제외) · 쓰기 84개 × 2계정 × (다른 행위자 · 헤더 없음) → 409 · 권한 없는 역할 → 403, 564건. 모두 일치.

## 추적 ID

R-04 · R-19 · R-24 · R-27 · R-28 덮음(`p3-bypass.spec.ts`). R-19는 요구 문장의 ‘DA가 설정을 열면 검수 기준 · 권한표 탭만’이 아니라 **최종 결정**(`resolution-rbac-r2.md` · 검수 기준은 사전 메뉴, 설정은 Admin 화면)대로 단언했다 — `requirements.json`의 문장이 옛것이라 정리가 필요하다.

## 조정자 판정 셋 — 추천

| 항목 | 추천 | 근거 |
|---|---|---|
| F-1209(모델 반영의 termId) | **낮음으로 내리고 고침은 뒤로** — `align`도 `wizard`처럼 다른 시스템 전용 용어를 없는 용어(`no_term`)로 | 이름은 같은 사람이 사전 검색에서 이미 본다(외주 tmod의 `/dictionary/search`에 `scope: system` 용어가 나옴). 남는 문제는 노출이 아니라 **전용 용어가 남의 모델에 들어가는 것**. 직접 재현은 못 했다 — 시험한 행은 `apply_term` 대상이 아니라 `not_allowed`였다 |
| F-1215(Admin의 회수) | **고침(중간)** — 회수 가드 · 재검사 권한 묶음(`approvals.service.ts:91` ACT_PERMS.withdraw · x-perm)에 `dict.common` 추가. PERMS는 그대로 | Admin은 신청 201이지만 회수 API는 403(전체 훑기로 확인). 회수는 전이표가 이미 ‘신청자 본인’만 허용해 넓어지지 않는다. 계약 조각 변경 필요 |
| F-1221(전용 도메인 이름) | **지금대로 유지 + 규칙을 글로** — ‘사전(dict.view)은 기관 전체 공개, 숨기는 것은 시스템 전용 **코드**와 **쓰는 곳**(R-28)’ | 외주 tmod의 도메인 · 용어 상세에 이름과 `targetSystem: RQMS`(시스템 코드)가 함께 나온다. 시스템 목록에서는 안 보이는 코드라, 이것까지 감출지만 결정하면 된다(낮음) |

## 검증

- `p3-matrix` 31 통과 · `p3-approvals` 16 통과 · `p3-bypass` 16 통과 · **2 실패(발견 재현)** · 건너뜀 0
- `permissions` 29 · `collab-permissions` 30 · `standard-content-audit` 10 통과 · 건너뜀 0
- `npm run typecheck` · `npm run lint` 통과(둘 다 e2e 폴더는 보지 않는다). `trace:test` · `test:record`는 하지 않음

## 바꾼 파일

`e2e/rbac/surface-map.json`(채움) · `permissions.spec.ts`(다른 파일이 도는 칸 건너뜀 — 단언 그대로) · 새 파일 `p3-matrix` · `p3-approvals` · `p3-bypass.spec.ts` · 이 보고. 제품 코드 · `perm-matrix.json`은 고치지 않았다.
