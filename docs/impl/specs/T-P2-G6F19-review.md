역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F19.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-082-p2-g6f19-appr-area-migration.md(마이그레이션 0020 · rules std-align 범위 예외)
작업: T-P2-G6F19 리뷰 — worktree t-p2-g6f19. 커밋 `e4ab6362` · `ff736a9d`(`git diff 49cfacc9..ff736a9d` — apps/api/src/model-imports/std-est.ts · model-imports.service.ts · approvals/approvals-input.ts · approvals.service.ts · std-align/context.ts · std-align.service.ts · packages/db/migrations/0020_dict_doc_area.sql + meta · packages/db/src/schema-appr.ts · packages/rules/src/std-align.ts + 시험).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **권한 · 열람**: stdEst의 pend가 호출자가 볼 수 있는 결재 중 문서만 세는지(canUserSeeDoc). 신청 연결 행의 doc이 볼 수 없는 계정에 번호를 주는 길. approvalsCreate area의 model.view 범위 재검사가 가드 + 서비스 둘 다인지, 범위 밖 · 지운 · off 영역이 400 VALIDATION_FORMAT field area인지.
- **마이그레이션 0020**: 제약을 넓히기만 하는지(데이터 지우기 · 다른 조건 바뀜 없음), meta snapshot · journal이 drizzle 형식에 맞는지, schema-appr.ts 정의와 SQL이 같은지, 되돌리는 길.
- **rules std-align**: `T-DONE + apply_term`만 허용되는지, 다른 코드 · 처리가 그대로 not_allowed인지, FE가 같은 규칙을 쓰는 화면 판정이 바뀌는 길.
- **stdEst 계산**: 목업 decompose 규칙(사용 용어 = term, 폐기 용어 · 결재 중 단어 = comb 등)과 맞는지, 계획 조회마다 계산하는 비용(큰 엑셀).
- **시험**: 새 단언이 결과(수 · 코드 · field · 칸 없음)를 직접 확인하는지, 볼 수 없는 계정 경우가 있는지.
- 조정자가 아는 것(지적하지 않음): 합격 E2E 실패 중 시험 · FE 원인 행(043 · 009 · 061 · 056 · 070 · 090 — 따로 처리) · 068 E2E는 병합 뒤 확인(worktree가 main packages dist를 씀, F-726) · 계약 설명 문구(std-align doc)가 구현과 다름(계약 몫).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 50줄 이내(접두 TPG6F19-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
