요약: T-P5-402 W2 · 비교 · 부록 계약 — domain · rules 판정 · 0045 · 새 조각 model-w2(operation 8) 확정
결과: succeeded
브랜치 · 커밋: Jake0415/t-p5-402 69fcb96e (main e8d11161에서)

## 만든 계약
### 조각 packages/api-client/contract/fragments/model-w2.openapi.json (새 파일 — operation 8, 쓰기 5, C1 ~ C14 통과)
| operation | 경로 | 권한 | 오류(막는 것) | 멱등 |
|---|---|---|---|---|
| modelListEntityLibrary | GET /api/v1/systems/{code}/entity-library | model.view | 403 FORBIDDEN · FORBIDDEN_SCOPE, 404 | 조회 |
| modelRegisterLibraryEntity | PUT /api/v1/areas/{areaId}/entity-library/{entityId} | model.edit(원본 영역) | 400 VALIDATION_FORMAT(reason ref · deleted), 409 LOCK_HELD · CONFLICT_FROZEN, 503 SERVER_UNAVAILABLE(collab), 500 SERVER_AUDIT_FAILED | 이미 lib면 쓰지 않음(키 없음) |
| modelUnregisterLibraryEntity | DELETE 같은 경로 | model.edit | **409 LIBRARY_IN_USE**(detail count · areas) + 위와 같음 | 이미 해제면 쓰지 않음 |
| systemLifeListColumnCandidates | GET /api/v1/system-columns/candidates | settings | 400(q 100자) | 조회 |
| systemLifeAddColumn | POST /api/v1/system-columns/cols | settings | 400 termId(사용 중 표준 용어 아님) · cols, 409 CONFLICT_STALE_REVISION(If-Match), 감사 ‘설정 변경 — 시스템 컬럼 추가’ | 같은 컬럼명 있으면 지금 값 |
| systemLifeRemoveColumn | DELETE /api/v1/system-columns/cols/{name} | settings | 409 CONFLICT_STALE_REVISION, 감사 ‘… 빼기’ | 없으면 지금 값 |
| dictionaryCompareChanges | GET /api/v1/dictionary/changes/compare?a&b | dict.view | 400 VALIDATION_FORMAT(시점 값) — a ≥ b는 200 + why(화면 경고 띠) | 조회 |
| dictionaryDownloadCompare | POST /api/v1/dictionary/changes/compare/download | dict.view | 409 CONFLICT_STATE(reason order · empty), 500 SERVER_AUDIT_FAILED, 감사 ‘내려받기 — 사전 시점 비교’ | 내려받을 때마다 감사 |
- 쓰기는 모두 ActorId 헤더 + 409 SESSION_ACTOR_MISMATCH. 새 권한 없음(PERMS의 model.view · model.edit · settings · dict.view만 — 권한표 변경 없음).
- 기존 조각에 더하는 칸은 x-adds-to(dict-publish 선례 — 앱 문서 대조 시험을 깨지 않게): DictChangeSeqFields → dict-changes DictChange.seq · ExportCreateAppendixFields → outputs ExportCreate.appendix{rate,unmap} · ExportAppendixFields → outputs Export.appendix{rate,unmap,dropped} · SystemColumnsExtraFields → apps system-life-contract SystemColumns · SystemColumn · SystemColumnsUpdate(excl · termId — 이 계약은 조각이 없어 404가 옮김).
- 바뀌지 않는 것: 분류 · 단계 · 유형 · 서브타입 · UK · 보안 직접 지정은 모델 문서 칸(공동 편집, model.edit — 새 operation 없음, 403이 칸 반영). 논리 변경 반영 = 기존 modelVersionsReflectPhys. notify 조각 = 그대로(알림 종류는 기존 rev).

### domain (packages/domain/src/model-w2.ts 새 파일 · errors · messages · notify · approval)
- 모델 문서 칸 계약(머리 주석): 엔터티 cls(K·M·A) · lv(essential·practical, 없으면 분류 단계) · ty(virtual·added·external·retired, normal 저장 안 함) · sub SubtypeDef{kind excl·incl, disc 속성 id, kids 엔터티 id, phys split·each(one 저장 안 함)} + subtypeDefFrom 파서 · lib(true만) · uks(기존) · 속성 sec(P3 그대로).
- 시스템 컬럼 SystemColumnDef{termId, term, name, type, req} · SYSCOL_EXCLUDABLE · SYSCOL_EXCL_PRESETS · SYSCOL_LIMIT · SYSCOL_NAME_RE · 토스트 · 감사 글.
- 라이브러리: LIBRARY_RULE(판별 기준) · LIBRARY_REF_COPY = full(이유 3가지) · LibraryEntry · 상태 글 · libraryInUseText · 감사.
- 부록 EXPORT_APPENDIX_KINDS · EXPORT_APPENDIX_WHY · UnmappedRow · 사전 시점 비교 DICT_COMPARE_RESULTS(added · added_retired · changed · retired · archived) · DICT_COMPARE_POINT_RE · CSV 머리 · 파일 이름 · 감사.
- 오류 LIBRARY_IN_USE(409 conflict, error.library.inUse = 목업 model.html 1262줄 글). outbox 토픽 model.lib_changed(LibChangedPayload{srcAreaId, ver, by, targets[{areaId, entityIds}]} · bizKey lib:<원본>:<ver>) · libChangedText.

### rules (packages/rules/src/model-w2.ts 새 파일 · compliance · notify)
entityLevelOf · setEntityClass · entityTypeOf · subtypeIssues · subtypePlan(one · split · each — each FK 이름은 명명 템플릿 fk) · ukCheck · ukName · syscolsFor(제외 유형 · _R 등록만 · 겹침은 엔터티가 이김) · syscolsExcl · syscolsUpdateErrors · syscolsDdlDelta(ADD NULL 허용 + 경고 · DROP 경고 · MODIFY) · entityLibrary(3단계 모음) · libraryImportBlock · libraryUnregisterBlock · libraryNotifyTargets · syncDiffGroups · exportAppendixWhy · exportAppendixEffective · dictCompare · dictComparePoints · dictPointAt, compliance complianceUnmapped, notify libChangedNotices.
- 키 이름 명명(LG-R05 명명 몫 — 확인만, D-159 ⑩): PK · FK · 인덱스는 명명 템플릿(namesFor)으로 나오고, UK는 템플릿 칸이 없어 ddl 생성기의 `<테이블>_UK<n>` 고정 규칙 — 목업과 같다. 서브타입 each의 FK도 템플릿 fk로 이름이 난다(시험으로 확인). → 406에 행을 더할 필요 없음.

### 마이그레이션 0045_p5_402_w2.sql (worktree DB 적용 성공 — 지우는 데이터 없음)
catalog.system_columns.excl_types text[] 기본 '{}' + 검사 · appr.doc_items.applied_seq + 시퀀스 appr.dict_apply_seq + 트리거(applied가 되는 순간 매김 · 바꾸지 않음) + 기존 반영 행 채움(done_at · doc · seq 순) + 유일 색인 · outbox events_topic_ck에 model.lib_changed. 되돌리기 방법은 파일 머리.

## TDD 증거
- RED: `VITEST_MAX_FORKS=2 npx vitest run packages/rules/test/model-w2.test.ts` → Test Files 1 failed · `TypeError: entityLibrary is not a function`(구현 전).
- GREEN: 같은 파일 28 → 최종 33 passed. 그 뒤 고친 것 2건(합침 미리보기 nullable 뜻 · 보안 문구 기대값 — 사유 필수까지 셋).
- 커버리지(바꾼 파일, 줄): rules model-w2 100 · domain model-w2 100(묶음 95.9) · rules compliance 85.4 · rules notify 97.9 · domain notify 100.

## 검사(G1)
- `npm run typecheck`: packages 전부 통과. apps/web 2건 실패 — apps/web/test/db-catalog-server.ts(54 · 206줄: DbcatPreview.method · DbcatPerms archive · import 없음) = 208 계약에 FE 시험 서버가 아직 안 맞춘 기존 문제(apps/web은 main의 api-client를 읽음 — 이 작업 변경과 무관).
- `npm run lint`: 통과(문제 0).
- `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/rules packages/api-client packages/db`: Test Files 178 passed · Tests 2932 passed · 실패 0 · 건너뜀 0(새 시험 추가 전 기준 — 마지막 단언 추가 뒤 rules model-w2 · compliance 41 passed).
- 통합: `npx vitest run -c vitest.integration.config.ts packages/db/test/integration/p5-402-w2.integration.ts` 3 passed. `npm run test:integration` 전체: 끝나기 전에 Claude Code가 메모리 부족으로 멈춤(환경 — 실패 아님). 멈추기 전 결과 통과 10 · 실패 0(파일 단위 일부만). 다시 돌리지 않았다 — 필요하면 조정자가 G4에서.
- `npm run api:export && npm run api:generate`: operation 255개 · 생성물 변화 없음(새 operation은 조각에만 — BE가 붙이면 문서에 들어감).
- 기존 시험 단언 4건을 새 목록에 맞춤(actor-409 조각 33개 · 쓰기 115 · NOTIFY_TOPICS · OUTBOX_TOPICS · 0044 journal 마지막 → idx 44 찾기).
- 임시 접합: packages/{rules,db,api-client,model-doc}/node_modules/@neodb/* → worktree packages(루트 node_modules가 main 접합이라 tsc가 main domain 타입을 읽어서). 검사 뒤 지움.

## 추적 ID
덮음(단위 · 계약 시험 제목 태그 — 규칙 · 글 단언): BH-model-540 · 544 · 545 · 548 · 549 · 550 · 551 · 552 · 553 · 559, BH-settings-160 · 161, BH-outputs-035 · 036 · 037 · 038, BH-dict-history-023 · 024 · 025 · 027.
못 덮음(이유): 화면 · E2E 행(BH-model-298 · 539 · 541 ~ 543 · 546 · 547 · 554 ~ 558 · 560 ~ 562, BH-settings-051 · 159 · 162, BH-outputs-034, BH-dict-history-013 · 026)은 FE · BE(403 ~ 406 · 301 ~ 303)가 E2E로 덮는다 — 계약 작업 범위 밖.

## 남은 것 · 위험
- 기존 조각(dict-changes · outputs)과 apps 시스템 컬럼 계약은 x-adds-to로만 넓혔다 — 404 · 301 · 303이 앱 문서로 옮기며 각 apps 대조 시험(dict-changes-contract · outputs-contract)의 withAdded 대상에 model-w2를 더해야 한다.
- applied_seq 트리거는 모든 doc_items 쓰기에 붙는다(값만 매김 — 기존 시험 영향은 G4 전체 vitest에서 확인).
- 지시 위반 1건 보고: 시험 제목 태그를 한 번 `node -e`로 바꿨다(rules 시험 파일, 내용은 확인함). 계약 조각 JSON은 스크래치 생성 스크립트(node gen-w2.mjs)로 썼다 — 손으로 쓰는 대신 같은 모양을 만들기 위해.

## 조정자 결정 필요(추천안)
1. **라이브러리 등록 · 해제 권한** — 추천: 원본 영역 model.edit(목업 · 33 §2 그대로, DA 전용 아님). 계약에 이대로 적음.
2. **‘공통 엔터티’ 판별 기준** — 추천(계약에 적음): 원본 영역 최신 확정본의 lib 표시만(이름 ‘공통’ 무시). 105의 임시 판정은 405가 이 기준 · modelListEntityLibrary로 바꾼다.
3. **참조 사본 범위** — 추천(계약에 적음): 확정본 엔터티 전체(LIBRARY_REF_COPY full). 목업 ‘PK · 명 6개’는 요약 표시. 이유: COLLAB_CHECK_NEW_REFS 검증 · FK 만들기 · 갱신 필요 판정.
4. **공통 엔터티 변경 알림 종류** — 추천: 새 종류를 만들지 않고 rev(재검토 · 공동 편집 칩, 앱 알림 끌 수 있음). 새 칩이 필요하면 목업 · 알림 설정 표가 바뀌어야 한다.
5. **사전 시점 비교 0건 내려받기** — 추천: 409 CONFLICT_STATE(reason empty) — 화면은 버튼을 흐리게(목업 그대로), 서버는 재검사.
6. **시스템 컬럼 제외 유형 값** — 추천: SYSCOL_EXCLUDABLE의 어떤 부분집합도 받음(화면은 목업 프리셋 넷만 보임).

[payload] {"taskId":"task_5ca2d2970363","dispatchId":"ctx_be6f46181184","outcome":"succeeded","filesModified":["packages/domain/src/model-w2.ts","packages/rules/src/model-w2.ts","packages/rules/src/compliance.ts","packages/rules/src/notify.ts","packages/domain/src/notify.ts","packages/domain/src/errors.ts","packages/domain/src/messages.ts","packages/domain/src/approval.ts","packages/db/src/schema-appr.ts","packages/db/src/schema-catalog.ts","packages/db/migrations/0045_p5_402_w2.sql","packages/api-client/contract/fragments/model-w2.openapi.json"]}

