# P3 W1 마무리(설계 B2) — 작업 나눔 (2026-12-10, 조정자 확정 — D-092 · D-093)

> 초안이다. 조정자가 검토 · 수정한 뒤 `docs/impl/01-task-list.md` §5 P3 행을 작업 표로 바꾸고, `docs/impl/trace/assign.json`의 `P3:<묶음>` 이름을 작업 ID로 바꾼다(단계 시작 관문 `trace:check --phase P3 --gate start`).
> 근거: 01-task-list §4 · §5(178 ~ 190줄) · 00-orchestration-plan §2 · §3.1 · §10(251줄) · 03-test-plan §2 · §3 · §6 · D-077 · D-090 · D-091(덧붙임 2 ~ 25) · `trace/requirements.json`(P3 행 893) · `trace/assign.json`(P3 rows 69 · screens 11) · `followups.md`(처리 시점 P3 열린 행 211).
> 셈 기준: followups는 **마지막 두 칸(처리 시점 · 상태)에 ‘P3’가 있고 닫히지 않은 F- 행**을 셌다 → 211행(조정자 추정 ‘약 98’보다 많음 — `열림 → 처리 시점 P3([속도] · D-069)` 꼴과 `G6F.. ## P3` 꼴을 모두 넣었기 때문, **확인 필요**). 본문에만 P3가 나오는 F-596 · F-685 · F-698 · F-743, 이미 닫힌 F-726은 뺐다.

---

## 1. 요약

| 항목 | 값 |
|---|---|
| 작업 수 | **74** |
| 역할별 | 계약 13 · 공동 편집 4 · BE 15 · FE 26 · UX 1 · QA 11 · 역할 시나리오 3 · 권한 감사 1 |
| 묶음 | ⓪ 앞당김 · 공통(22) · ① 사전 엑셀 일괄(9) · ② 후보 큐 · 공표(6) · ③ 도메인 그룹 · 검수 기준(5) · ④ 데이터 타입(5) · ⑤ 공식 ERD · 나머지 산출물(4) · ⑥ 용어 자동분석 · 공통표준 새 판(5) · ⑦ 알림 · 셸(8) · ⑧ 개인정보 R5(4) · ⑨ 코드 · 코드값(4) · 단계 끝(2) |
| 추적 행 | P3 893행 = 작업에 배정 877 + 제외(exempt) 16. **미배정 0** |
| followups | P3 열린 211행 = 작업에 배정 208 + 조정자 몫 2(F-452 · F-476) + **미배정 1(F-779 — P4 넘김 결정 제안)** |
| 다음 마이그레이션 번호 | `0022`부터(main 마지막 `0021_illegal_logan.sql`) — 계약 줄 순서대로 배정 |

### 1-1. 계약 줄(공용 패키지 `packages/*` · 마이그레이션 · 잠금 파일 — 하나씩)
`001 행위자 확인` → `007 사전 계약 보강` → `101 사전 엑셀 일괄` → `501 산출물 · 공식 ERD`(Chromium 의존성 — 위험 먼저) → `004 결재 · 감사 보강` → `701 알림` → `011 모델 · 판정 보강` → `201 후보 큐 · 공표` → `301 도메인 그룹 · 검수 기준`(PERMS 변경) → `401 데이터 타입` → `901 코드 · 코드값` → `801 R5` → `601 용어 자동분석 · 새 판`
- 순서 이유: ① 치명(F-721)을 첫째로 ② D-091로 P2 시험이 fixme로 기다리는 사전 행(213 · 219 · MS-dictionary-1)과 높음 F-801 · F-693 ③ 가장 큰 · 위험한 묶음(10만 행) ④ 헤드리스 Chromium 한글 글꼴(설치 묶음까지 닿는 위험)을 일찍 ⑤ 결재 높음 3건(F-690 · F-828 · F-642) ⑥ 알림 — F-811 · BH-model-531 · F-716이 기다림 ⑦ 모델 높음(F-809 · F-689) — 012(model-doc) 뒤.
- 마이그레이션이 있는 계약: 007(적용 범위 칸) · 101(batch) · 501(필요 시) · 004(doc_items 색인 · 실행 취소 기록) · 701(notify) · 011(판정 투영 키) · 201 · 301 · 401 · 901 · 801 · 601 — 번호는 병합 순서대로 조정자가 정한다.
- 공동 편집 줄(`packages/model-doc` · `apps/collab`): `012` → `013` → `704` → `802`. 012는 계약 줄과 **동시에** 시작하는 안(파일 겹침 없음 · package.json 안 바꿈) — **확인 필요**(‘공용 패키지는 하나씩’ 규칙을 model-doc에도 적용할지).

### 1-2. 병렬 순서 제안(동시 4 ~ 5개, 계약 1 포함)
| 차례 | 계약 줄 | 함께 띄울 작업(파일 안 겹침) | 비고 |
|---|---|---|---|
| **1(P3 시작)** | 001 | 012(공동 편집) · 019(UX 목업 정정) · 016(BE 서버 후속 정리) · 017(FE 모델 화면 후속 정리) | **첫 병렬 묶음**. 019는 목업을 먼저 고쳐 FE 기준을 확정(병합 뒤 조정자가 `trace:extract`) |
| 2 | 007 | 002(BE 행위자 가드) · 003(FE 행위자 처리) · 020(QA 도구) · 022(FE 모델 공동 편집 · 버전 후속) | 012 계속 |
| 3 | 101 | 008(BE 사전) · 009(FE 사전) · 021(QA E2E 정리) · 705(FE 셸 나머지) | |
| 4 | 501 | 102(BE worker 일괄) · 103(BE 일괄 API) · 104(FE 1 ~ 4단계) · 010(FE 사전 정리) | 103은 apps/api만, 102는 apps/worker만 |
| 5 | 004 | 502(BE 산출물 · Chromium) · 105(FE 5단계) · 503(FE 산출물) · 018(FE 표준 맞추기 정리) | |
| 6 | 701 | 005(BE 결재) · 106(FE 6단계) · 107(FE 업로드 이력) · 013(collab) | |
| 7 | 011 | 702(BE 알림) · 006(FE 결재함) · 109(QA 엑셀 · T11) · 504(QA 산출물) | 108(S-23)은 106 · 107 병합 뒤 |
| 8 | 201 | 014(BE 모델 보강) · 703(FE 알림) · 704(collab outbox) · 108(S-23) | |
| 9 | 301 | 202(BE 후보) · 015(FE 모델 보강) · 203(FE 후보 큐) · 707(QA 알림) | |
| 10 | 401 | 302(BE 도메인 · 정책) · 204(FE 공표) · 303(FE 도메인 그룹) · 706(FE 모델 트리) | |
| 11 | 901 | 402(BE 타입) · 304(FE 검수 기준) · 403(FE 타입) · 205 · 206(S-24 · QA) | |
| 12 | 801 | 902(BE 코드) · 708(FE 전체 검색) · 305 · 404(QA) | 802(model-doc 칸)는 801 · 901 뒤 |
| 13 | 601 | 804(BE R5) · 802(공동 편집) · 405(S-26 제안) | |
| 14 | — | 602(BE 새 판 · 자동분석) · 603(FE 마법사) · 604(FE 공통표준) · 803(FE R5) · 903(FE 코드 — 802 뒤) | |
| 15 | — | 605 · 904(QA) · 951(권한 감사) · 952(T11 성능) | → G5 마지막 묶음 · G6 |
- 자리가 비면 같은 역할 다음 작업을 당긴다. 사용량 80%에서 새 배정 중지는 그대로.
- FE는 같은 파일을 만지는 작업을 한 줄로: **모델 화면** 017 → 022 → 015 → 706 · **사전 화면** 009 → 010 → 107 → 204 → 903 · **셸** 705 → 703 → 708.
- BE의 `apps/worker/src/judge`는 016 → 014 → 302 순서(같은 파일).

---

## 2. 작업 표

난이도 이유는 L3 이상만. ‘닫는 추적 행’은 `requirements.json` phase P3 행을 이 작업에 배정한 것(대표 · 개수). QA 묶음 끝 작업은 시험을 보강하지만 행의 배정 작업은 구현 작업으로 둔다.

### ⓪ 앞당김 · 공통(P3 첫 묶음 — D-077 · D-091에서 넘어온 일)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-001 | 쓰기 요청 행위자 확인 계약 — 쓰기 헤더(화면이 아는 계정 id) · 오류 코드 1개(계정 바뀜 409) · 공용 클라이언트 · 계약 검사 규칙 | ⓪ | 계약 | L3 — 보안(세션 경계) · 모든 쓰기 operation | P2 G6 통과 | `packages/domain/src/errors.ts` · `packages/api-client/src/fetch.ts` · `contract/fragments/*.json` · `src/contract-check.ts` | 없음(시험 이름 `[F-721]`) | F-721 · F-723 |
| T-P3-002 | 전역 행위자 가드 — 헤더 계정 ≠ 세션 계정이면 쓰기 전 409 · 헤더 없는 쿠키 쓰기 거절 · 통합 시험(두 계정 쿠키 바꿔치기 · 감사 없음) | ⓪ | BE | L4 — 보안 · 모든 쓰기 경로 | 001 | `apps/api/src/auth/guards.ts` · `common` · 컨트롤러 x-errors | 없음 | F-721 |
| T-P3-003 | 행위자 거절 처리 — `/auth/me` 재확인 → 계정 바뀜 처리(D-056) · 멱등 키 · 간직본 버림 · 공용 클라이언트 밖 쓰기(FormData 올리기) 헤더 · E2E 두 탭 1건 | ⓪ | FE | L2 | 001(E2E는 002 병합 뒤) | `apps/web/src/(api 포트 · session)` · `pages/import-excel/uploadPort.ts` | 없음 | F-721 |
| T-P3-004 | 결재 · 감사 계약 보강(결재 고도화) — 처리 [실행 취소](BH-approvals-131 · 132) · 사본 ‘재추가’ · **반려 재검사 서버 API**(제외 항목 목록) · 클라이언트 사건 감사 operation · ApprovalCreate area · 사본 엔터티 행 전 값 · after 종류별 스키마 · ApplyResult impacts · doc_items 색인 · 목록 docId 열람 | ⓪ | 계약 | L3 — 결재 상태 머신 · 감사 | 501 다음 차례 | `packages/domain/src/approval.ts` · `rules` · `contract/fragments/approvals.openapi.json` · 마이그레이션 | 없음(F 시험 이름) | F-690 · F-828 · F-642 · F-729 · F-754 · F-387 · F-366 · F-741 · F-437 · F-358 |
| T-P3-005 | 결재 고도화 구현 — 실행 취소 · 재추가 · 반려 재검사 서버 판정(원본 + 변경 칸) · 사건 감사(허용 act · 권한 · 횟수 제한) · area · 멱등 재생 열람 재확인 · 작성 상태 감사 sysCode | ⓪ | BE | L3 — 상태 머신 · 트랜잭션 | 004 | `apps/api/src/approvals` · `audit` | 없음 | F-690 · F-828 · F-642 · F-729 · F-754 · F-741 · F-437 · F-724 · F-718 |
| T-P3-006 | 결재함 고도화 — [실행 취소] · 반려 표시 재검사를 서버로(checkPort 묶음 재구성 · 상세 조회 제거) · [버리고 이동] 감사 호출 + S-19 단언 복원 · 바구니 복원 · 바뀐 칸 한글 이름 · 결재함 후속 | ⓪ | FE | L2 | 004(E2E는 005 뒤) | `apps/web/src/pages/approvals` · `model`(버리고 이동) | 없음 | F-690 · F-828 · F-642 · F-829 · F-702 · F-708 · F-713 · F-717 · F-782 · F-820 |
| T-P3-007 | 사전 계약 보강(D-091) — 검색 eng · 차수 질의 `fcha` · 필터 팝오버 질의 칸 · **적용 범위 칸(마이그레이션)** · 삭제 영향 나눔 · 이력 항목 타입(why · 빈 문자열/NULL) · 최근 변경 정렬 · 미리 검사 바뀐 칸 · 분해 결과 · 신청 검사 규칙(scope · 정수 범위 · 스키마 식별자 · group/class 반영) · 정규화(NBSP · match 빈 값) | ⓪ | 계약 | L3 — 사전 스키마 · 검사 규칙(신청 ↔ 반영 일치) | 001 | `packages/db/src/schema-dict.ts` + `0022` · `rules`(dict-check · dict-search) · `contract/fragments/dict*.openapi.json` | (계약 부분 — 단언은 009) | F-814 · F-819 · F-305 · F-801 · F-693 · F-802 · F-823 · F-401 · F-409 · F-373 · F-414 · F-402 · F-415 · F-398 · F-306 · F-766 · F-371 · F-400 |
| T-P3-008 | 사전 API 보강 — 위 계약 구현 · contains 순위 · 쪽 상한 안내 | ⓪ | BE | L2 | 007 | `apps/api/src/dict` · `approvals`(apply FIELDS) | 없음 | F-814 · F-819 · F-801 · F-693 · F-802 · F-823 · F-409 · F-373 · F-414 · F-402 · F-415 · F-398 · F-400 · F-371 · F-767 · F-406 |
| T-P3-009 | 사전 화면 계약 연결 — 영문명 열 · 필터 팝오버(제정 차수) · 적용 범위 폼 · 삭제 영향 나눔 · 이력 표기 · 최근 변경 기본 · 분해 자동 채움 · **D-091 fixme 해제** | ⓪ | FE | L2 | 007(E2E는 008 뒤) | `apps/web/src/pages/dictionary` · `dict-grid` | MS-dictionary-1 · BH-dictionary-213 · 219 (3) | F-814 · F-819 · F-305 · F-801 · F-693 · F-802 · F-826 · F-373 · F-798 |
| T-P3-010 | 사전 · 직접 등록 표 · 바구니 후속 정리(오류 표시 순서 · 집계 · 가상화 이어 받기 · 403 안내 시험 PERMS 기준 · 분해 우선순위 등) | ⓪ | FE | L2 | 009(같은 파일) | `apps/web/src/pages/dictionary` · `dict-grid` | 없음 | F-370 · F-382 · F-384 · F-407 · F-408 · F-426 · F-429 · F-430 · F-662 · F-692 · F-701 · F-705 · F-715 · F-719 |
| T-P3-011 | 모델 · 판정 계약 보강 — 완전히 지우기 operation + 감사 · DenyReason `role-changed` · 삭제 용어 = 연결 끊김(준수율 · modelCheck 입력 · 판정 문맥 purged) · modelCheck 물리 기준 입력 · stdJudge 엔터티 행 · **판정 투영 키 ent_id(마이그레이션)** · 판정 입력 사전 읽기 · plan-context 공용화 · 시스템 편집자 칸 · catalog 칸 확장 검토 · **전체 검색 operation**(결재 문서 · 모델 엔터티, 열람 필터 — 708용) | ⓪ | 계약 | L3 — 판정 투영 키 · modelCheck 입력 | 012 · 701 다음 차례 | `packages/rules`(modelCheck · stdJudge · compliance) · `domain/collab-rpc.ts` · `db/schema-judge.ts` · `contract/fragments/model-*.openapi.json` | 없음 | F-689 · F-529 · F-530 · F-804 · F-809 · F-711 · F-776 · F-558 · F-758 · F-599 · F-793 · F-788 · F-792 · F-637 · F-316 · F-728 |
| T-P3-012 | model-doc 문서 구조 보강 — 물리 반영 기준 `pm`(반영 시점 스냅샷 참조) · ViewSnap 숨긴 관계 · 보기 순서 · 관계 FK 만들기 실행 함수 · 참조 사본 원본 새 판 갱신(ref-modified 허용 조건) · 연결 참조 서명(MD-50) · 화면 쓰기를 공용 쓰기로 · 엔터티 그린 순서 · 엔터티 읽기 함수 · 배타 관계 · 직접 인덱스 · 속성 표준 용어 id · 특수 이름 ID 사전 | ⓪ | 공동 편집 | L4 — Yjs 문서 구조 · 기존 문서 호환 | P3 시작 | `packages/model-doc` | 없음(행은 015) | F-454 · F-481 · F-559 · F-451 · F-694 · F-756 · F-696 · F-467 · F-821 · F-703 · F-561 |
| T-P3-013 | collab 보강 — 역할 일부 변경(모델러 남음)을 세션 회수와 가름 · 저장 경로 작성 상태 자동 기록(손 편집 · 묶음 경로) · 서버 쪽 작업 완료 영역 판정 · replayWithin · restore why · 완전히 지우기 collab 쪽 | ⓪ | 공동 편집 | L4 — collab 세션 · 회수 전파 | 011 · 012 | `apps/collab` | 없음(행은 015) | F-804 · F-716 · F-736 · F-805 · F-602 · F-649 |
| T-P3-014 | 모델 계약 보강 서버 — 완전히 지우기 API + 감사 · 연결 끊김 서버 준수율 · modelCheck 입력 · worker 문맥 purged · 물리 기준 입력 · stdJudge 엔터티 행(api · worker 견줌) · 투영 키 · 재구축 실패 기록 · plan-context 합치기 · byEnt 키 · 시스템 편집자 칸 · 전체 검색 API | ⓪ | BE | L3 — 판정 투영 · 세대 | 011 · 016 | `apps/api/src/model-*` · `std-align` · `apps/worker/src/judge` · `intake` | BH-standardize-068 (1) · D-094 덧붙임 1: BH-ddl-042 · 044(DDL 물리 미반영 — 범위에 apps/api/src/outputs 추가) | F-689 · F-529 · F-809 · F-711 · F-776 · F-778 · F-775 · F-558 · F-758 · F-599 · F-793 · F-788 · F-792 · F-728 · F-454 · F-481 |
| T-P3-015 | 모델 화면 계약 보강 연결 — [물리에 반영] · 관계선 숨기기 · 트리 FK 만들기 · 참조 사본 원본 갱신 · 완전히 지우기 · 연결 끊김 표시 · role-changed 문구 · 연결 서명 기록 · 모델 검증 일괄 처리 · 트리 도메인 묶음 · 보기 삭제 안내 · 시점 비교 열기 · **D-091 fixme 해제** | ⓪ | FE | L3 — 캔버스 · 관계 · 여러 계약 | 011 · 012 · 013(E2E는 014 뒤) | `apps/web/src/pages/model` | BH-model-249 · 408 · 409 · 410 · 427 · 500 · 501 · 502 · 508 · 514 · 516 · 525 · 536 · 537 (14) · D-094 덧붙임 1: BH-ddl-042 · 044 화면 · BH-model-237(미니맵 900, F-797) · 190 · 407 | F-454 · F-689 · F-694 · F-756 · F-696 · F-529 · F-530 · F-804 · F-809 · F-661 · F-815 · F-816 · F-817 · F-821 · F-703 · F-778 |
| T-P3-016 | 서버 후속 정리 — 판정 통합 시험 잠금 대기 · 고정 이어받기 만료 · 가짜 RPC · judge.scan singletonKey · 늦은 훑기 stale · 사본 schema_name 시점 · 가져오기 취소 시험 · 첫 저장 기록 통합 시험 | ⓪ | BE | L2 | 없음(014 전에) | `apps/api/src/model-versions` · `model-imports` · `apps/worker/src/judge` · `install.ts` | 없음 | F-563 · F-564 · F-565 · F-566 · F-570 · F-571 · F-746 · F-658 · F-762 · F-613 · F-623 · F-421 · F-521 · F-388 · F-806 |
| T-P3-017 | 모델 캔버스 · 패널 후속 정리 | ⓪ | FE | L2 | 없음(015 전에 — 같은 파일) | `apps/web/src/pages/model/canvas` · 패널 | 없음 | F-475 · F-478 · F-600 · F-622 · F-654 · F-669 · F-670 · F-688 · F-709 · F-722 · F-727 · F-733 · F-759 · F-763 · F-764 · F-765 · F-770 · F-785 · F-787 |
| T-P3-018 | 표준 맞추기 · 엑셀 정의서 가져오기 · 결재 모델 문서 화면 후속 정리 | ⓪ | FE | L2 | 없음 | `apps/web/src/pages/standardize` · `import-excel` · `approvals`(모델 문서) | 없음 | F-604 · F-606 · F-617 · F-626 · F-637 · F-668 · F-707 · F-760 · F-772 · F-773 · F-774 · F-777 · F-460 · F-444 · F-812 · F-734 |
| T-P3-019 | 목업 정정 묶음(목업이 틀린 것만 + 변경 기록 + 동작 목록) | ⓪ | UX | L1 | P3 시작 | `docs/ux/mockups` · `docs/ux/*.md` · `trace/behaviors`(동작 목록 — 쓰기 범위 확인 필요) | 없음 | F-671 · F-672 · F-677 · F-699 · F-784 · F-797 · F-798 · F-692 · F-709 · F-458 · F-459 · F-441 |
| T-P3-020 | 시험 도구 정리(도구 — 수정 2회까지) — release-bundle 느린 시험 분리 · vitest 한도 기록 · scan-images 예외 · Allure 직렬화 · DB 연결 수 · 종료 훅 근거 · 흔들리는 시험 3건 · collab 환경 변수 · nginx | ⓪ | QA(도구) | L1 | 없음 | `scripts/` · `vitest`/`playwright` 설정 · `infra/`(F-392 — 쓰기 담당 확인 필요) | 없음 | F-263 · F-392 · F-603 · F-612 · F-761 · F-830 · F-794 · F-795 · F-800 · F-810 · F-813 |
| T-P3-021 | E2E 견고성 정리 — 시드 복원 · 경고 분기 · 표지 접두 · 무태그 판정 · 툴팁 정확 단언 · skip 범위 · 정규식 · 경과 시간 제한 | ⓪ | QA | L2 | 없음 | `e2e/behaviors` · `e2e/fixtures` · `e2e/perf` | 없음 | F-403 · F-404 · F-405 · F-512 · F-513 · F-514 · F-522 · F-605 · F-818 · F-822 · F-824 · F-825 |
| T-P3-022 | 모델 공동 편집 · 버전 · 시스템 화면 후속 정리(collabFake 배치 경계 · heldUpdate · 복구 비교 · 시스템 편집자 경고 · 작업 시작 재조회) | ⓪ | FE | L2 | 017 | `apps/web/src/pages/model/collab` · `model-confirm` · `system` · `test/collabFake.ts` | 없음 | F-567 · F-568 · F-569 · F-598 · F-609 · F-628 · F-631 · F-665 · F-728 · F-744 · F-747 · F-789 |
| T-P3-023 | P2 G6 2회차 남은 실패 — 결재 approvals-g6b11 · g6b11-b 32건(locator.fill 시간 초과 공통 원인 먼저) | ⓪ | FE | L2 | 없음 | `apps/web/src/pages/approvals` · `e2e/behaviors/approvals-g6b11*.spec.ts` | P2 행 재통과 | F-832 |
| T-P3-024 | P2 G6 2회차 남은 실패 — 모델 model-g6b02 · g6b03 · g6b06 17건 | ⓪ | FE | L2 | 017 | `apps/web/src/pages/model` · `e2e/behaviors/model-g6b0{2,3,6}.spec.ts` | P2 행 재통과 | F-833 |
| T-P3-025 | P2 G6 2회차 남은 실패 — 시나리오 7 · system · shell · req · std-import 6 · perf 가져오기 · states-gen 재생성 · changedDuringRun 도구 결함 | ⓪ | QA | L2 | 없음 | `e2e/scenarios` · `e2e/behaviors` · `e2e/perf` · `scripts/states-gen.mjs` · `scripts/trace-test.mjs` | P2 행 재통과 | F-831 · F-834 · F-835 · F-836 |
| T-P3-026 | (029 · 030 · 031로 나눔 — 2026-12-10) P1 ~ P2 추적 행 시험 채우기 — 시험 없음 123 · 단위만 22(coverage.md 목록) | ⓪ | QA | L2 | 025 | `e2e/behaviors` · `e2e/states` | P1 ~ P2 145행 | F-837 |
| T-P3-029 | P1 ~ P2 추적 행 시험 채우기 ① 모델 · DDL · 가져오기 59행(026 나눔) | ⓪ | QA | L2 | 025 | `e2e/behaviors/model-p3cov*.spec.ts` · 기존 시험 태그 | 59행 시험 · 분류표 | F-837 |
| T-P3-030 | P1 ~ P2 추적 행 시험 채우기 ② 시스템 · 로그인 43행(026 나눔) | ⓪ | QA | L2 | 025 | `e2e/behaviors/system-p3cov*.spec.ts` · 기존 시험 태그 | 43행 시험 · 분류표 | F-837 |
| T-P3-031 | P1 ~ P2 추적 행 시험 채우기 ③ 사전 · 결재 · 표준 맞추기 43행(026 나눔) | ⓪ | QA | L2 | 025 | `e2e/behaviors/dictionary-p3cov*.spec.ts` · 기존 시험 태그 | 43행 시험 · 분류표 | F-837 |
| T-P3-033 | ERD 이미지 내보내기(D-094 덧붙임 1) | ③ | FE | L2 | 501 · 502 | `apps/web/src/pages/model`(내보내기) | BH-model-042 · 046 · 047 · 049 ~ 052 | — |
| T-P3-034 | 모델 검증 한 번에 처리 나머지(D-094 덧붙임 1) | ③ | FE | L3 | 015 | `apps/web/src/pages/model`(검증) | BH-model-483 · 484 · 486 ~ 489 | — |
| T-P3-035 | 추적 배정 정리 — trace-lib P3 ID 인식 · D-094 배정 반영 · trace:extract(도구) | ⓪ | QA | L2 | 029 | `scripts/trace*` · `docs/trace/assign.json` | D-094 표 · F-871 · F-898 | F-871 |
| T-P3-036 | UX 정정 묶음 2 — 목업 · 동작 목록 · UX 문서 정정 | ⓪ | UX | L2 | 없음 | `docs/ux/mockups` · `docs/ux/*.md` · `docs/impl/trace/behaviors` | 없음 | F-846 ~ 850 · F-858 · F-861 · F-878 · F-883 · F-884 · F-894 · F-902 · F-911 |
| T-P3-037 | QA 묶음 P3-1 — 리뷰 후속 시험 6건 + F-721 행위자 거절 E2E fixme 해제 | ⓪ | QA | L2 | 003 | `e2e/**` · `apps/web/test/collabFake.ts` | 없음(F 시험) | F-721 · F-923 · F-924 · F-929 · F-930 · F-931 · F-933 |
| T-P3-038 | 사전 화면 E2E 회차 — 최근 변경 기본에 기존 E2E 맞추기 · D-091 fixme 해제 · states-gen 병합 작업 실행 | ⓪ | QA | L2 | 009 · 010 | `e2e/**` · `scripts/states-gen.mjs` | MS-dictionary-1 | F-970 · F-971 · F-972 |

### ① 사전 엑셀 일괄(왕복) — SC-13 · SC-15, 3만 행(D-108) · 보류 · 재검증
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-101 | 사전 엑셀 일괄 계약 — batch 스키마(묶음 · 행 · 보류 · 입력 지문) · 헤더 매핑 공용(T-P2-301 재사용) · 신규/동일/충돌 분류(rules checkItem 재사용) · 진행률(폴링 — 701 뒤 SSE) · 보정 · 이어서 작업 · 편집용 내려받기 · **엑셀 일괄 결재 문서 종류** · 오류 가이드 · 20MB/3만 행(D-108) 상한 · multipart 공용 호출 | ① | 계약 | L3 — 3만 행(D-108) · 분류 규칙 · 결재 연결 | 007 | `packages/db`(dict batch · 마이그레이션) · `rules` · `domain`(IMPORT_ISSUE_CODES) · `contract/fragments/dict-batch.openapi.json`(새) · `api-client/src/fetch.ts` | ST-R04 · MD-08 · MD-09 · MD-38 (4) | F-396 · F-435 · F-386 · F-418 |
| T-P3-102 | 일괄 처리 작업(worker) — 업로드 저장 → 스트리밍 읽기(SAX) → 행별 판정 → `batch_rows` COPY → 진행률 · 재검증 · 보류 | ① | BE | L3 — 3만 행(D-108) 스트리밍 · 메모리 | 101 | `apps/worker/src/jobs`(dict-batch 새) · `intake` | 없음 | F-424 · F-418 |
| T-P3-103 | 일괄 API — 업로드 · 묶음 쪽 조회 · 보정 저장 · 자동 수정 · 찾아 바꾸기 서버 검증 · 신청(결재 문서) · 반영 · 편집용 내려받기 · 업로드 이력 | ① | BE | L3 — 결재 · 반영 트랜잭션 | 101 | `apps/api/src/dict-batch`(새) · `approvals/apply*` | 없음 | — |
| T-P3-104 | SC-13 1 ~ 4단계 — 업로드 · 헤더 매핑 미리보기 · 검증 · 분류 비교 · 단계 막대 · 하단 바 | ① | FE | L2 | 101 | `apps/web/src/pages/excel-import`(새) | SC-13 · BH-excel-import-001 ~ 040 · 140 (43) | — |
| T-P3-105 | SC-13 5단계 결과 검토 · 보정 — 가상화 표(그리는 행 약 40) · 자동 수정 미리보기 · 찾아 바꾸기 | ① | FE | L3 — 3만 행(D-108) 가상화 · 편집 | 104 | 같은 곳 | BH-excel-import-041 ~ 110 (67) | — |
| T-P3-106 | SC-13 6단계 신청 · 저장 · 이어서 작업 · 반영본 · 다시 검증 · 예시 · 조회 전용 배너 | ① | FE | L2 | 105 | 같은 곳 | MS-excel-import-1 ~ 4 · BH-excel-import-111 ~ 139 (31) | — |
| T-P3-107 | SC-15 업로드 이력 · 사전 [편집용 내려받기] · 결재함 엑셀 일괄 문서 · 정의서 가져오기 공용 매핑 행 | ① | FE | L2 | 101 · 010 | `apps/web/src/pages/uploads`(새) · `dictionary` · `approvals` · `import-excel` | SC-15 · MS-uploads-1 · 2 · MS-dictionary-3 · MS-approvals-2 · BH-uploads-* · BH-dictionary-016 ~ 018 (51) | — |
| T-P3-108 | 시나리오 S-23 사전 엑셀 일괄 왕복(3만 행(D-108)) | ① | 역할 시나리오 | L3 — 단계 · 역할 많음 · 3만 행(D-108) | 102 · 103 · 106 · 107 | `e2e/scenarios/s23-*.spec.ts` | S-23 (1) | — |
| T-P3-109 | 엑셀 일괄 E2E 보강 + T11(3만 행(D-108) · 20MB 상한 · 진행률 · 가상화 40행) · 시험 파일 표본 | ① | QA | L2 | 102 ~ 107 | `e2e/behaviors` · `e2e/perf` · 표본 파일 | (104 ~ 107 행 시험 보강) | — |

### ② 후보 큐 · 공표 — SC-14 · SC-16 공표(제정차수)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-201 | 후보 큐 · 공표 계약 — 후보(모델링 중 등록 · DA 결정 채택/보류/기각) · 미사용 전환 · 삭제 보관 · 영구 삭제 · 연관 항목 재진단 · 공표 차수(FB-6 `11-fb6-contract.md`) · 변경 내역 차수 칸 · 권한 id | ② | 계약 | L3 — 상태 전이 · 차수 고정 | 011 다음 차례(004 · 007 병합) | `packages/db`(candidates · publications) · `rules` · `contract/fragments` | MD-12 · 24 · 35 · 42 · 43 (5) | — |
| T-P3-202 | 후보 큐 API · 공표 트랜잭션 · 재진단 작업 | ② | BE | L3 — 공표 트랜잭션 · 재진단 | 201 | `apps/api/src/dict` · `apps/worker` | 없음 | — |
| T-P3-203 | SC-14 후보 큐 + 모델 · 표준 맞추기의 후보 등록 연결 | ② | FE | L2 | 201 | `apps/web/src/pages/candidates`(새) · `standardize` | SC-14 · MS-candidates-1 · 2 · BH-candidates-001 ~ 038 (40) · D-094 덧붙임 1: BH-model-067 · 078 · 080 · 170 · 125 · 126 · 017 | F-644 |
| T-P3-204 | SC-16 공표 · 사전 상세(연관 탭 · 영구 삭제 · 미사용 · 삭제 보관) | ② | FE | L2 | 201 · 107 | `apps/web/src/pages/dict-history` · `dictionary` | MS-dict-history-1 · 2 · BH-dict-history-* · BH-dictionary-(연관 · 영구 삭제 등 20) (43) | — |
| T-P3-205 | 시나리오 S-24 후보 큐 → 공표 | ② | 역할 시나리오 | L2 | 202 ~ 204 | `e2e/scenarios` | S-24 (1) | — |
| T-P3-206 | 후보 큐 · 공표 E2E(묶음 끝) | ② | QA | L2 | 202 ~ 204 | `e2e/behaviors` | (203 · 204 시험 보강) | — |

### ③ 도메인 그룹 · 검수 기준 — SC-17 · SC-43(rules-policy, 정책 버전)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-301 | 도메인 그룹 · 분류 + 검수 기준 정책 버전 계약 · **새 권한 `rules.edit`(DA · Admin, R-19)** — 권한표 변경 → 조정자 결정 D-xxx · `npm run rbac:matrix` | ③ | 계약 | L3 — 정책 판 · 권한표 변경 | 201 | `packages/rules`(PERMS · policy) · `db` · `contract/fragments` | 없음(행은 303 · 304 · 951) | — |
| T-P3-302 | 도메인 그룹 · 검수 기준 API — 정책 판 저장 · 고정 · 판정 재계산 트리거 | ③ | BE | L3 — 정책 판 바뀜 → 재판정 | 301 · 014 | `apps/api/src/dict` · `rules-policy`(새) · `apps/worker/src/judge` | 없음 | — |
| T-P3-303 | SC-17 도메인 그룹 · 분류(+ 사전 · 직접 등록 표 그룹 칸) | ③ | FE | L2 | 301 | `apps/web/src/pages/domain-groups`(새) | SC-17 · MS-domain-groups-1 · 2 · BH-domain-groups-* · BH-dict-grid · dictionary 7 (74) | — |
| T-P3-304 | SC-43 검수 기준 + 모델 화면이 정책 값을 따름(BH-model-450 뒷절반) | ③ | FE | L2 | 301 | `apps/web/src/pages/rules`(새) · 설정 메뉴 | SC-43 · MS-rules-1 · 2 · BH-rules-* · BH-model-450 (58) | — |
| T-P3-305 | 도메인 그룹 · 검수 기준 E2E(묶음 끝) | ③ | QA | L2 | 302 ~ 304 | `e2e/behaviors` | (303 · 304 시험 보강) | — |

### ④ 데이터 타입 — SC-19 전체(타입 요청 포함)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-401 | 데이터 타입 · 축약명 · 타입 요청 계약 — 시스템 전용 타입 권한(대상 시스템 코드, R-27) · 참조 영향 미리보기(열람 가능 버전만, R-28) · 길이 인자 표준 외 타입 시드 | ④ | 계약 | L2 | 301 | `packages/db`(types) · `rules` · `contract/fragments/catalog.openapi.json` | 없음 | F-673 |
| T-P3-402 | 데이터 타입 API · 타입 요청 처리 · 참조 영향 | ④ | BE | L2 | 401 | `apps/api/src/catalog` | 없음 | — |
| T-P3-403 | SC-19 데이터 타입 화면 전체 | ④ | FE | L2 | 401 | `apps/web/src/pages/datatypes`(새) | SC-19 · MS-datatypes-1 ~ 3 · BH-datatypes-* · BH-dictionary 3 (94) | — |
| T-P3-404 | 데이터 타입 E2E + BH-model-279 · 281 길이 칸 전환 시험 보강 | ④ | QA | L1 | 402 · 403 | `e2e/behaviors` | (403 시험 보강) | F-673 |
| T-P3-405 | 시나리오 S-26(제안) 타입 요청 → DA 처리 → 모델 반영 | ④ | 역할 시나리오 | L2 | 402 · 403 | `e2e/scenarios` | 새 S 번호 — 확인 필요 | — |

### ⑤ 공식 ERD · 나머지 산출물 — SC-38 나머지 · 서버 헤드리스 Chromium(한글 글꼴)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-501 | 산출물 나머지 계약 — 종류(준수검사 결과 · 용어 사용 현황 · 개인정보 컬럼 목록 · 모델 검토 · 변경 이력 · 공식 ERD PDF/PNG/SVG) · ExportCreate 테이블 선택(entityIds) · 개인정보 내려받기 사유 감사 · **worker 런타임 의존성(Playwright Chromium — package.json · lock)** | ⑤ | 계약 | L3 — 잠금 파일 · 렌더 계약 | 101 | `contract/fragments/outputs.openapi.json` · `domain` · `db/schema-outputs.ts` · `apps/worker/package.json`(계약 담당 몫인지 확인 필요) | (OUT-R04 계약 부분 — 단언은 503) | F-808 |
| T-P3-502 | 산출물 생성기 나머지 · 시트 거르기 · 헤드리스 Chromium 렌더(web 인쇄 전용 경로) · 한글 글꼴(이미지 · 오프라인 묶음) | ⑤ | BE | L3 — 렌더 · 글꼴 · 설치 묶음(release-bundle 시험 대상) | 501 | `apps/worker/src/outputs` · `apps/api/src/outputs` · `infra`(글꼴 — 담당 확인 필요) | 없음 | F-473 · F-790 |
| T-P3-503 | SC-38 나머지 카드 · 트리 테이블 선택 · 인쇄 전용 ERD 경로 · **D-091 fixme 해제(OUT-R04)** | ⑤ | FE | L2 | 501 | `apps/web/src/pages/outputs` · 인쇄 경로(새) | OUT-R04 · MS-outputs-1 · BH-outputs-* · BH-model 3 (34) | F-808 · F-827 |
| T-P3-504 | 산출물 E2E + 공식 ERD 한글 글꼴 렌더 확인(PDF 글자 추출 · 그림 비교) | ⑤ | QA | L2 | 502 · 503 | `e2e/behaviors` | (503 시험 보강) | — |

### ⑥ 용어 자동분석 · 공통표준 새 판 — SC-35 · SC-18 올리기
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-601 | 용어 자동분석(모델 → 용어 → 모델) · 공통표준 새 판 올리기(판 비교 · 충돌 검토 · 이전 판 보관 — FB-6) · 복합어 중복 경고 계약 | ⑥ | 계약 | L3 — 판 비교 · 모델 반영 경로 | 201 · 012 · 801 | `packages/rules` · `db`(common_editions 확장) · `contract/fragments` | MD-07 · MD-56 (2) | — |
| T-P3-602 | 공통표준 새 판 적재 · 비교 · 충돌 + 용어 자동분석 API(모델 반영은 표준 맞추기 적용 경로 재사용) | ⑥ | BE | L3 | 601 | `apps/api/src/dict` · `term-wizard`(새) · `apps/worker` | 없음 | — |
| T-P3-603 | SC-35 용어 자동분석 마법사(다섯 단계 · 이어서 하기) | ⑥ | FE | L3 — 다섯 단계 · 모델 반영 | 601 | `apps/web/src/pages/term-wizard`(새) | SC-35 · MS-term-wizard-1 · 2 · BH-term-wizard-* · 모델 · 표준 맞추기 진입 5 (93) | — |
| T-P3-604 | SC-18 공통표준 새 판 올리기 · 비교 | ⑥ | FE | L2 | 601 | `apps/web/src/pages/std-common` | MS-std-common-1 · BH-std-common-* (56) | — |
| T-P3-605 | 용어 자동분석 · 새 판 E2E + 시나리오 S-27(제안) 새 판 올리기 → 충돌 검토 | ⑥ | QA | L2 | 602 ~ 604 | `e2e` | (603 · 604 시험 보강) | — |

### ⑦ 알림 · 셸 — 상단 알림 · SSE · 알림 설정(PN-50) · 신청 · 결재 집계(MD-37)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-701 | 알림 계약 — notifications · notify_prefs 스키마 · outbox 토픽(결재선 · 작업 완료 참조 · 전체 되돌리기 · 작성 상태) · SSE `/api/v1/events`(열람 필터 · 재연결 · 세션 회수 시 끊기) · 집계 · 알림 설정 | ⑦ | 계약 | L3 — SSE · 열람 필터 · outbox | 004 | `packages/db`(notify 새 스키마) · `domain` · `contract/fragments/notify.openapi.json`(새) | MD-27 · MD-37 (2) | F-716 · F-811 · F-543 |
| T-P3-702 | notify 모듈 · worker 발송 · SSE(LISTEN/NOTIFY · 여러 프로세스) · 집계 API | ⑦ | BE | L3 — 실시간 전파 · 열람 필터 | 701 | `apps/api/src/notify`(새) · `apps/worker/src/jobs` | 없음 | F-716 · F-811 |
| T-P3-703 | 상단 알림 센터 · SSE 구독 · 알림 설정 · 결재함 집계 · 결재 알림 · BH-model-531 · 522 알림 단언 되살림 | ⑦ | FE | L2 | 701 · 705 | `apps/web/src/shell` · `mypage` · `approvals` | MO-53 · PN-52 · PN-54 · BH-_shell(알림 12) · BH-approvals-137 ~ 142 · BH-model-531 (22) | F-811 · F-543 |
| T-P3-704 | collab outbox 쓰기 — 전체 되돌리기 · 작업 완료 참조 알림 · 작성 상태 | ⑦ | 공동 편집 | L2 | 701 · 013 | `apps/collab` | 없음 | F-811 · F-543 · F-716 |
| T-P3-705 | 셸 나머지 — 사용자 메뉴 · 제품 정보 · 단축키 창 · 화면 안내 · 세션 · 다른 탭 변경 · 토스트 · 모달 · 탭 · 표 행 · 바구니 · 결재함 숫자 | ⑦ | FE | L2 | 없음 | `apps/web/src/shell` · 공용 컴포넌트 | BH-_shell-001 ~ 077 중 58 (58) · D-094 덧붙임 1: BH-model-228(단축키) | F-652 · F-653 · F-675 |
| T-P3-706 | 공용 모델 트리 — 찾기 · 거르기 · 접기 · 최근 연 엔터티 · 끌기 | ⑦ | FE | L2 | 015(같은 파일) | `apps/web/src/(모델 트리 컴포넌트)` | BH-_shell-078 ~ 113 (35) · D-094 덧붙임 1: BH-model-237 트리 넓히기 | — |
| T-P3-707 | 알림 · SSE · 셸 E2E(nginx 경유 SSE) + 시나리오 S-28(제안) 신청 → 결재선 알림 → 집계 | ⑦ | QA | L2 | 702 ~ 704 | `e2e` | (703 · 705 시험 보강) | — |
| T-P3-708 | 전체 검색 창(Ctrl+K — 사전 · 결재 문서 · 모델 · 화면) | ⑦ | FE | L2 | 011 · 014 · 705 | `apps/web/src/shell` | BH-_shell-021 ~ 026 (6) | F-275 |

### ⑧ 개인정보 보호조치(R5, FB-10)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-801 | R5 계약 — 분류 통일(일반 · 고유식별 · 민감 + 암호화 · 근거) · 도메인 보안 속성 · 상속 + 예외 규칙 · 검수 기준 경고 · 테이블 정의서 열 | ⑧ | 계약 | L3 — 상속 규칙 · 여러 화면 · 산출물 | 301 · 501 | `packages/domain` · `rules` · `db`(dict domains 칸) · `contract/fragments` | LG-R10 (1) | — |
| T-P3-802 | model-doc 속성 칸 추가 — 개인정보 분류 · 예외(R5) + 코드 그룹 연결(MD-32) 한 번에 · 쓰기 검증 | ⑧ | 공동 편집 | L3 — 문서 구조 칸 · 기존 문서 호환 | 801 · 901 · 012 | `packages/model-doc` · `apps/collab` | 없음 | — |
| T-P3-803 | R5 화면 — 모델 속성 표시 · 상속 · ERD 아이콘 · 사전 도메인 보안 속성 · 정의서 미리보기 열 | ⑧ | FE | L2 | 801 · 802 | `apps/web/src/pages/model` · `dictionary` · `outputs` | BH-model 4 (165 ~ 380 중) (4) | — |
| T-P3-804 | R5 서버 — 정의서 열(worker) · 검수 기준 경고(modelCheck 입력) · 도메인 보안 속성 저장 | ⑧ | BE | L2 | 801 | `apps/api/src/dict` · `apps/worker/src/outputs` | 없음 | — |

### ⑨ 코드 · 코드값 — MD-30 · 31 · 33 · MD-32
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-901 | 표준코드 · 코드값 신청 계약 · 모델 컬럼 코드 그룹 연결(model-doc 칸은 802) | ⑨ | 계약 | L2 | 401 | `packages/rules`(dict-check 코드) · `db`(dict codes) · `contract/fragments` | MD-30 ~ 33 (4) | — |
| T-P3-902 | 코드 · 코드값 신청 · 반영 · 코드 그룹 조회 | ⑨ | BE | L2 | 901 | `apps/api/src/dict` · `approvals/apply*` | 없음 | — |
| T-P3-903 | 코드 · 코드값 신청 화면 · 모델 컬럼 코드 그룹 연결 · 공통표준 코드값 보완 담기 · **D-091 fixme 해제(127 · 174)** | ⑨ | FE | L2 | 901 · 802 · 204 | `apps/web/src/pages/dictionary` · `dict-grid` · `model` · `std-common` | BH-dict-grid 13 · BH-dictionary 13(127 · 174 포함) (26) | F-350 |
| T-P3-904 | R5 · 코드 E2E(묶음 끝) | ⑨ | QA | L2 | 802 · 803 · 902 · 903 | `e2e` | (803 · 903 시험 보강) | — |

### 단계 끝
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P3-951 | P3 권한 감사 — rules.edit · 일괄 신청 · 후보 결정 · 공표 · 타입 요청 · R-27 · R-28 · out.export 개인정보 · 알림 · 행위자 409 + R-04 surface-map · 앞 단계 권한 회귀 | 단계 끝 | 권한 감사 | L2 | 각 묶음 병합 | `e2e/rbac` | R-19 · R-24 · R-27 · R-28 (4) | F-270 |
| T-P3-952 | T11 성능 — 3만 행(D-108) 왕복 · 가상화 40행 · 사전 5만 재판정 · 300 엔터티 쓰기 멈춤(넘으면 P6 결정) | 단계 끝 | QA | L2 | 109 · 015 | `e2e/perf` | 없음 | F-372 · F-466 |

### 2-1. assign.json 묶음 이름 → 작업 ID 바꾸기(조정자, 단계 시작)
| assign.json `P3:` 이름 | 작업 ID |
|---|---|
| 사전 엑셀 일괄 | 101 · 104 · 105 · 106 · 107 · 108 |
| 엑셀 일괄 문서(D-091) · 사전 엑셀 왕복(D-091) | 107 |
| 후보 큐 · 공표 | 201 · 203 · 204 · 205 |
| 도메인 그룹 · 검수 기준 | 303 · 304 (R-19 → 951) |
| 데이터 타입 화면 | 403 (R-24 · 27 · 28 → 951) |
| 공식 ERD · 나머지 산출물 · 산출물 테이블 선택(D-091) | 503 |
| 용어 자동분석 · 공통표준 새 판 | 601 · 603 · 604 |
| 알림 · 알림(작업 완료 참조 알림 outbox 토픽, D-091) | 701 · 703 · 705 · 706 · 708 |
| 개인정보 보호조치(R5) | 801 · 803 |
| 코드 · 코드값 · 코드 · 코드값(D-091) | 901 · 903 |
| 사전 최근 변경 계약 · 사전 검색 결과 영문명 칸 · 사전 필터 팝오버 제정 차수(D-091) | 009 |
| 모델 계약 보강(F-756 · 트리 FK · 물리 반영 · 완전히 지우기 · 참조 사본) · collab 회수 이유 나눔 · 삭제 용어 연결 끊김(준수율 · 검사 문맥 · 캔버스) | 015 |
| 삭제 용어 연결 끊김(판정 문맥 purged) | 014 |
- 제외(exempt) 16행: BH-_shell-114 ~ 120 · BH-candidates-037 · BH-datatypes-088 · BH-excel-import-028 · 029 · 134 · 138 · BH-outputs-026 · BH-rules-051 · BH-uploads-038(목업 장치) — 그대로.

---

## 3. 배정 안 된 것 · 조정자 몫

### 3-1. 추적 행
- **0행.** P3 893행 모두 위 작업에 배정(877) 또는 제외(16).

### 3-2. followups
| F | 심각도 | 내용 | 처리 제안 |
|---|---|---|---|
| **F-779** | 높음 | 설정 › 기관의 기관 사전 이름 readOnly · SMTP 서버 · 발신 주소 칸 없음(계약에 저장 경로 없음) | **미배정** — 화면(settings.html)이 P4, SMTP는 P4 ‘SSO · 메일’ 묶음. 조정자 결정(D-xxx)으로 P4 넘김 권장. 높음이라 P3 G6 전에 결정 기록이 없으면 관문 실패(03-test-plan §6 ‘미룬 항목 확인’). P3에서 하려면 004 · 005 · 006에 ‘기관 정보 저장’ 덧붙임 |
| F-452 | 중간 | assign.json model.json 행 몰림 · 미배정 49행 | 조정자 몫(단계 시작 assign 정리 — 작업 아님). 이미 처리됐는지 확인 필요 |
| F-476 | 중간 | 비슷한 용어 늦은 응답 | 상태 칸이 ‘406 수정 3에서 고침(b6bc599)’ — **닫음 표시만**(조정자) |

### 3-3. P3로 넘어온 fixme 시험(D-090 보류 → P3에서는 **해제 필수** — 지금 단계 행의 건너뜀은 G6 실패)
BH-model-249 · 408 · 409 · 410 · 427 · 500 · 501 · 502 · 508 · 514 · 516 · 525 · 531 · 536 · 537 · BH-standardize-068 · BH-dictionary-127 · 174 · 213 · 219 · MS-approvals-2 · MS-dictionary-1 · MS-dictionary-3 · OUT-R04 · BH-model-450(뒷절반) · BH-model-522(알림 단언, F-811)
→ 각각 015 · 014 · 703 · 903 · 009 · 107 · 503 · 304 지시서에 ‘fixme 해제 + 단언 약화 금지’로 적는다.

---

## 4. P3 끝 관문 확인 항목 · 위험

### 4-1. G5(묶음 끝 — 묶음마다, 실행 최대 2회)
- 반론 리뷰(읽기 전용) 치명 · 높음 0 · 그 묶음 followups 정리.
- T11 성능 묶음: ① 엑셀 일괄(3만 행(D-108) · 20MB 먼저 걸리는 쪽 · 스트리밍 · 진행률 · 가상화 약 40행) — **미측정 = 실패**. ⑤ 공식 ERD는 성능 수치 없음(렌더 성공 · 글꼴로 판정 — 기준 수치가 필요하면 확인 필요).
- 처리 시점이 그 묶음인 `[속도]` 항목: 닫음 · 시험 추가(이름에 F-번호) · 결정 기록 중 하나.

### 4-2. G6(P3 끝 — 깨끗한 main, 최대 2회)
- `trace:check --phase P3 --gate end`: P1 ~ P3 행 모두 통과 또는 제외(누적 — P1 · P2 행도 다시 판정).
- 위 3-3 fixme 전부 해제.
- 시나리오: S-23 · S-24 + 조정자가 더한 S-번호(제안 S-26 · 27 · 28 — 01-task-list §2에 적고 `trace:extract` · assign).
- **높음 이상 `[속도]` 열림 0**: P3 처리 시점 높음 이상 — F-721(치명) · F-275 · F-642 · F-689 · F-690 · F-693 · F-696 · F-779 · F-801 · F-808 · F-809 · F-811 · F-828. F-779만 작업 밖(결정 기록 필요).
- 권한표: 301의 `rules.edit` 추가 → 결정 기록 + `npm run rbac:matrix` 차이 첨부 · 951 감사 통과.
- 설치 묶음 시험(release-bundle, 약 30분): 502가 이미지 · 글꼴(infra/release)을 바꾸면 그 작업 G1과 G6에서.
- 단계 끝 요약에 `[속도]` 항목 수(닫음 · 시험 추가 · 넘김 · 열림).

### 4-3. 위험
| 위험 | 내용 | 대응 |
|---|---|---|
| 3만 행(D-108) 성능 | worker 스트리밍 · COPY · 메모리, 5단계 보정 표 가상화, 진행률, 재검증 비용 | 101에서 상한 · 쪽 크기 · 입력 지문 먼저 확정, 102에서 행 수별 시간 · 메모리 기록, 109 · 952에서 T11. 강화 · 조정은 P6 |
| 헤드리스 Chromium 한글 글꼴 | worker 런타임에 Playwright Chromium(지금 루트 devDependency 1.65.2) → `apps/worker/package.json` · lock 변경, 이미지 · 오프라인 묶음에 글꼴 · Chromium 포함, release-bundle 시험 | 계약 줄 4번째로 당김. 의존성 추가는 잠금 파일이라 계약 작업 하나로. infra 쓰기 담당 확인 필요 |
| SSE | nginx 버퍼링 · 시간 제한, 여러 api 프로세스 LISTEN/NOTIFY, 열람 필터(canUserSeeDoc), 세션 회수 · 계정 바뀜 시 스트림 끊기, 재연결(Last-Event-ID) | 701에서 계약, 707에서 nginx 경유 E2E. 엑셀 진행률은 처음엔 폴링, 701 뒤 SSE |
| 쓰기 행위자 확인(F-721) | 모든 쓰기 operation x-errors · 컨트롤러 · FormData 경로까지. 빠뜨리면 G6 미룬 항목 실패 | 001이 계약 검사 규칙으로 강제, 002가 전역 가드 + 통합 시험 |
| model-doc 구조 변경 | pm · ViewSnap · 속성 칸 추가가 기존 문서 · 스냅샷 해시 · 제출 사본과 호환돼야 함 | 012 · 802를 L4 · L3로, 옛 문서 읽기 시험 필수. 802는 R5 · 코드 칸을 한 번에 |
| 권한표 변경 | rules.edit 새 권한 · 타입 요청 권한 | 위임 모드 결정 기록 + rbac:matrix |
| 마이그레이션 번호 · journal 충돌 | 계약 줄 12개 중 대부분 마이그레이션 | 병합 순서대로 조정자가 번호 배정(0022 ~) |
| DB 연결 수(F-810) | 동시 worktree 4 ~ 5개에서 sqlstate 53300 | 020에서 max_connections · 풀 크기 점검을 첫 차례에 |
| 셸 P3 행 118 | `_shell` 화면 기본값이 P3라 P1 셸 동작까지 P3 행 — 일부는 이미 시험이 있을 수 있음 | 시작 때 `trace:check --phase P3`로 이미 통과 행을 빼고 705 · 706 범위를 줄임(확인 필요) |
| 작업 수 74 | 계약 줄 13개가 직렬이라 일정의 중심 | 계약 줄 뒤에서 구현은 4 ~ 5개 동시. 정리 작업(010 · 016 ~ 022)은 계약 기다리는 동안 채움 |

### 4-4. 확인 필요(추측하지 않음)
1. followups 셈 기준(211 vs 약 98) — 어느 기준으로 관문에서 셀지.
2. 공동 편집 012가 계약 줄과 동시에 `packages/model-doc`을 바꿔도 되는지.
3. worker 런타임 의존성(Playwright Chromium) 추가를 계약 담당이 하는지, `infra/`(글꼴 · 이미지 · F-392 nginx) 쓰기 역할이 누구인지.
4. 전체 검색(708)의 결재 문서 · 모델 엔터티 검색 API가 지금 있는지(목업 app.js 2915 ~ 2945은 사전 · 결재 문서 · 모델 · 화면을 찾음).
5. BH-approvals-131 · 132(F-690 실행 취소)의 지금 배정 단계 — P3 행 목록에 없다.
6. erd.html 목업의 추적 행이 0 — 공식 ERD 인쇄 레이아웃 기준이 erd.html인지, outputs.html ERD 카드인지.
7. 새 시나리오 번호 S-26(타입 요청) · S-27(새 판 충돌) · S-28(알림) 채택 여부.
8. E2E 파일 작성 주체(구현자가 맡은 E2E 파일 vs QA) — P2 관행대로 지시서마다 정함.
9. F-372 · F-466(성능)을 P3 952에서 재측정만 하고 넘으면 P6로 결정할지.
10. UX 019가 `docs/impl/trace/behaviors/*.json`(동작 목록)을 고치는지(계획 §15 ‘UX 담당이 동작 목록을 고치고 trace:extract’) — 쓰기 범위 표에는 `docs/ux`만 있음.

---

## 5. 지시서 초안 — T-P3-001 (첫 계약 작업)

```
역할: 계약
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다 — typecheck · lint · 바뀐 경로 vitest만(DB 없음).
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 결정 docs/impl/decisions/D-077-p2-g6f02-adopt-actor-check-split.md(‘F-721 작업의 뼈대’ 절 전체), docs/impl/followups.md F-721 · F-723 행, docs/arch/05-api-contract.md §0 · §1(오류 코드 · x-errors · 조각 규칙), docs/arch/01-backend-architecture-v1.md §13.6(세션), packages/domain/src/errors.ts(SESSION_ORIGIN_MISMATCH 선례 — 39줄), packages/api-client/src/fetch.ts(97 ~ 118줄 — if-match · idempotency-key 붙이는 자리), packages/api-client/src/contract-check.ts(400 ~ 435줄 x-errors 검사), packages/api-client/contract/open-operations.json(@public · @session 목록)
작업: T-P3-001 쓰기 요청 행위자 확인 계약 — 쓰기 헤더 · 오류 코드 · 공용 클라이언트 · 계약 검사 규칙
난이도: L3 — 보안(세션 경계), 모든 쓰기 operation에 닿음
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: t-p3-001(main 최신 기준). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1` 한 번. db:up · npm install 금지.
시작 조건: P2 G6 통과 · P3 계약 줄 첫째. 마이그레이션 없음(필요해 보이면 멈추고 `orca orchestration ask`).
동시에 도는 작업: T-P3-012(packages/model-doc) · 019(docs/ux) · 016(apps/api · apps/worker) · 017(apps/web) — 이 파일들은 건드리지 않는다.

## 배경
같은 브라우저 다른 탭에서 다른 계정으로 로그인해 쿠키가 바뀐 뒤, 원래 탭이 /auth/me로 알아채기 전에 보낸 쓰기 요청이 새 계정으로 처리된다(D-077 R4-01, 리뷰어 판정 치명). 화면만으로는 닫을 수 없고 서버가 ‘요청을 만든 계정’과 ‘인증된 계정’을 견줘야 한다. 이 작업은 그 계약만 정한다 — 서버 가드는 T-P3-002, 화면 처리는 T-P3-003.

## 만들 것
1. packages/domain: 오류 코드 1개(이 작업은 새 오류 코드 1개 허용) — 추천 `SESSION_ACTOR_MISMATCH` · 409 · area session · key `error.session.actorMismatch` · basis `D-077 · F-721`. 이름 · 상태(409 vs 다른 값)를 정하고 이유 한 줄. 화면 문구 키도 함께.
2. packages/domain: 헤더 이름 상수(예: `ACTOR_HEADER`) · 대상 메서드(POST · PUT · PATCH · DELETE) · **제외 operation 목록과 이유**(로그인 · 로그아웃 등 계정이 없거나 계정을 바꾸는 요청 — open-operations.json @public · @session을 하나씩 판정). ‘쿠키 세션 쓰기 요청에 헤더가 없으면 거절’(D-077 추천)을 규칙으로 적는다. **설정으로 끄는 장치를 만들지 않는다**(D-077 — 끄면 보안이 낮아짐).
3. packages/api-client `createApiClient`: 설정에 계정 id 공급 함수(예: `actor?: () => string | null | undefined`)를 받아 쓰기 메서드에만 헤더를 붙인다(GET · HEAD 안 붙임, 값이 없으면 안 붙임, 제외 operation 안 붙임). 409 응답이 새 코드로 좁혀지는지(toApiError). 공용 클라이언트 밖 쓰기(FormData 올리기 — F-435)용으로 같은 헤더를 만드는 도우미를 내보낸다.
4. 계약 조각(contract/fragments/*.json): 모든 쓰기 operation에 헤더 parameter(공통 정의 한 곳) + x-errors에 새 코드 + 409 응답. 조각 수 · operation 수를 보고.
5. contract-check: ‘쓰기 operation(제외 목록 밖)은 새 코드를 x-errors에 가져야 한다’ 규칙 + RED 사례. apps/api 생성 문서(apps/api/openapi/openapi.json)는 이 작업 범위 밖이라 그쪽 검사가 002 병합 전까지 깨지면 — 규칙을 조각에만 거는지 / 002에서 켜는지 정하고 **멈추고 ask**(main G4를 깨뜨리지 않는다).
6. F-723: contract/fragments/model-work.openapi.json `WorkSetDenyReason` 설명에서 남은 ‘deleted는 404 NOT_FOUND’ 문장 정리.
7. 생성물이 필요하면 `npm run api:generate`(T-P2-201b 선례) — 생성물 손으로 고치지 않는다.

## 범위(쓰기 허용)
packages/domain/src/** · packages/api-client/src/**(generated는 생성 명령으로만) · packages/api-client/contract/** · 각 패키지 test/**

## 금지
apps/* · packages/model-doc · packages/db · 마이그레이션 · 목업 · docs/*(test-runs 제외) · package.json · package-lock.json · PERMS · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md · main 병합/push · 다른 worktree DB.
명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지). 파일 수정은 Edit/Write 도구로.

## 권한 영향
권한 id · PERMS 변경 없음. 역할과 상관없이 ‘헤더 계정 ≠ 세션 계정’이면 409(권한표 행 아님). 보고에 ‘권한표 변경 없음’을 적는다.

## 추적 ID
assign.json 배정 행 없음. 시험 제목에 `[F-721]`(G6 미룬 항목 확인 — 시험 이름에 F-번호)을 넣고 실제 판정을 단언한다.

## 시험(RED 먼저 — 스킬 tdd-workflow)
- domain 단위: 코드 · 상태 · 키 · 헤더 상수 · 제외 목록.
- api-client 단위: 쓰기 4 메서드 헤더 붙음 · GET 안 붙음 · 공급 함수가 null이면 안 붙음 · 제외 operation 안 붙음 · 409 → 새 코드 · FormData 도우미.
- contract-check 단위: 쓰기 operation x-errors에 새 코드가 없으면 실패(RED) → 조각 갱신 뒤 통과(GREEN).

## 검사(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/api-client` (실패 0 · 건너뜀 0) · 바꾼 파일 줄 커버리지 80%(`npx vitest run --coverage --coverage.include=<바꾼 파일>`) · RED→GREEN 기록. DB · API 구현이 없으므로 test:integration 없음. 출력은 파일로 받아 요약만.

## 보고 → worker_done
바꾼 파일 · 오류 코드(이름 · 상태 · 키) · 헤더 이름 · 제외 operation 목록과 이유 · 바뀐 조각 수 · operation 수 · contract-check 규칙 적용 범위(5번 결정) · 002 · 003이 이어받을 것(가드 위치 제안 · 화면 처리 순서) · 명령별 통과/실패/건너뜀 수 · RED→GREEN · 커밋 해시.
```
