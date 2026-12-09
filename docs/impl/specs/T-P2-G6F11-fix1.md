역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6F11.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F11-review.md(main 체크아웃), 설계 docs/arch/01-backend-architecture-v1.md §13.2(열람 범위) · docs/spec/da-feature-spec/30-metadata-design.md 163 ~ 168, 목업 docs/ux/mockups/approvals.html 481 ~ 508 + assets/app.js 685 ~ 689 · dictionary.html 693 ~ 702(목업 = 사양).
작업: T-P2-G6F11 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f11, 마지막 819e70a)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)

## 조정자 판정 — 치명 1 · 높음 6 중 01 ~ 05 · 07 채택 + 06 범위 줄임 + 중간 1(08)(지적마다 실패하는 시험 먼저 → 고침)
- **01(치명) 결재 중 사본의 엔터티명 · 컬럼명 · 물리명이 시스템 열람 권한만으로 보임**(dict-usage.ts 54 · doc-impact.ts): §13.2 — 신청자 · 결재선 밖 사용자는 **마지막 확정본**을 본다. 사용처는 **사용자별로 볼 수 있는 버전을 먼저 고른 뒤** 역참조를 읽는다(모델 버전 조회가 이미 쓰는 열람 판정 함수를 그대로 — 새 규칙을 만들지 않는다). 목록 · 건수 · 50건 자르기 · docImpact 집계 모두 같은 필터. 통합 시험: 결재 중 버전만 있는 영역 — 신청자 · 결재자에게는 보이고, 시스템 열람만 있는 계정에게는 확정본 내용(없으면 0건)만.
- **02 테이블명이 있는 엔터티의 엔터티 용어 역참조 없음**(packages/rules/src/std-align.ts 230 `judgeRefs` — 판정 행이 없는 엔터티를 건너뜀): 판정 행이 생기는지와 상관없이 살아 있는 엔터티마다 엔터티 용어 · 단어 역참조를 만든다. **이 작업에 한해 `packages/rules/src/std-align.ts`의 `judgeRefs`와 그 시험 파일만 쓰기를 허용한다**(조정자 결정 — 지금 계약 작업 G6F15는 packages/rules를 건드리지 않는다). 내보내는 함수의 이름 · 인자 · 반환 형은 바꾸지 않고, 그 밖의 공용 패키지 파일은 고치지 않는다. 시험은 역참조를 직접 심지 말고 **worker 투영 → 상세 API usages**까지 실제 경로로(BH-dictionary-215).
- **03 ‘자기 승인’ 감사 분류 없음**(approvals.service.ts 517 · audit/kinds.ts 22): 감사 종류 ‘자기 승인’을 `self`로 묶어 감사 목록의 분류 · 필터에 나오게 한다(목업 approvals.html 143 · audit.html 29). 감사 목록 API 통합 시험(kind · 필터).
- **04 섞인 막음인데 409**(approvals.service.ts 281): 예약 잠금은 그대로 두고 **예약 충돌과 형식 · 규칙 막음을 함께 판정**한다 — 막음이 모두 ‘같은 항목 신청 중’일 때만 409 CONFLICT_DUPLICATE, 다른 막음이 하나라도 섞이면 400(목업 dictionary.html 693 ~ 702). 시험: 같은 이름 · 약어 충돌 + 규칙 위반이 함께 있는 요청.
- **05 목록과 건수가 어긋남**(apps/worker/src/judge/build.ts 102 · std-align.service.ts 108 ~ 115 · 156): 새 엔터티 사유(MD-54)가 items에는 나오는데 head.counts에는 없다 → 엔터티 미지정만 남으면 화면 칩이 0건이 되고 ‘처리할 항목’ 필터가 풀린다. **목록 · 건수 · 처리 판정이 같은 엔터티 판정 결과를 쓰게** 한다(apps/worker · apps/api 안에서 — rules judgeCounts를 고쳐야만 되면 02의 예외 범위 밖이므로 고치지 말고 보고).
- **07 영향 계산**(doc-impact.ts 95): ① 영역별 최신 투영만 보지 않는다 — 볼 수 있는 버전을 상태별(작업본 · 결재 중 · 확정본)로 집계(목업 app.js 686 ~ 689, 01의 열람 필터 적용) ② 도메인을 참조하는 항목에 용어뿐 아니라 **엔터티 용어**도 넣는다(목업 approvals.html 481 ~ 508).
- **08(중간) 클라이언트가 보낸 warnAtSubmit을 그대로 저장**(approvals.service.ts 303): 입력 after에서 예약 칸을 버리고 서버 검사 결과로만 채운다(신청 시점 기록을 꾸밀 수 없게).
- **06 연결 기준 변경(MD-51) 추정 — 범위 줄임**(rows.ts 68): 설계 MD-50은 연결할 때 ‘참조 서명’을 저장하고 MD-51이 지금 서명과 비교한다. 먼저 **연결 표시(model extra.attrs의 term · s 등)에 연결 당시 값(서명 · 용어 버전 · 약어)이 저장돼 있는지 확인**한다. ① 있으면 그것과 지금 값을 비교하도록 고친다(물리명 추정을 없앤다). ② 없으면 **이번에 저장 칸을 만들지 않는다**(model-doc 형식 + FE 연결 동작이 함께 바뀌는 일 — F-696, P3). 그때는 지금 추정을 두되, 사전이 바뀌지 않았는데 물리명만 다른 경우에 사유가 붙는 것(틀린 양성)을 막을 수 있으면 막고(예: 판정이 이미 ‘컬럼명 ≠ 용어’ 사유를 내는 경우와 겹치지 않게), 못 잡는 경우(약어는 같고 도메인 정의만 바뀜 · 연결 행 T-DONE)를 주석과 보고에 그대로 적는다.

## 하지 않는 것
- 09(검사 문맥 크기 · 사용처 SQL 집계) → F-697. 응답 노출(impact · warnAtSubmit · final_unassigned)은 G6F15 병합 뒤 G6F16.
- G6F15가 같은 생성물(types.gen · openapi.json · check-context 사본)을 바꿨다 — **이번 회차에서 main을 받지 않는다**. 병합 전에 조정자가 따로 ‘main 받기 + 다시 생성’을 지시한다.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api apps/worker packages/rules/test`(std-align 관련) · `npm run test:integration`(바뀐 파일: dict.usage · approvals-g6f11 · approvals-apply · approvals · std-align · 감사 목록 + apps/worker/test/integration) · `npm run api:check`
- E2E는 이번 회차에 돌리지 않는다(FE · 계약 대기 행이 대부분 — 연결 회차에서).
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

보고 → `worker_done`: 지적별 고친 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 06은 ‘저장된 연결 당시 값이 있었는지’와 고른 갈래 · 스스로 정한 것 · 커밋 해시.
