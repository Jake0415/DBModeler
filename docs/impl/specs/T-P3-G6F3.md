역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 결정 docs/impl/decisions/D-117-p3-perf-30k.md(성능이면), 아래 행의 동작 목록(docs/impl/trace/behaviors/*.json) · 목업
작업: T-P3-G6F3 P3 G6 수정 ③ 모델 화면 · S-06 · S-19
난이도: L3   모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: t-p3-110(옛 브랜치 Jake0415/t-p3-110 — main에 병합됨, 다시 씀)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).

## 공통(P3 G6 1회차 → 2회차 전 수정 묶음, D-119)
- G6 1회차: main 7f6ac37d, run 폴더 `D:/project/DBModeler/.trace/runs/2026-12-12T05-02-59-616Z`(playwright.json에 실패 메시지 · 첨부), 보고서 `D:/project/DBModeler/docs/impl/trace/coverage.md`(‘통과하지 않은 행’).
- worktree를 받으면 **먼저 `git merge --ff-only main`**(조정자 허락 — main만. 이 worktree의 옛 브랜치는 이미 main에 병합됨). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- 행마다 할 일:
  - **실패**: 원인을 찾는다. 제품이 목업 · 동작 목록(docs/impl/trace/behaviors/*.json)과 다르면 **제품을 고친다**. 시험이 사양과 다르게 단언하면 시험을 고친다(단언을 약하게 하지 않는다 — D-094 §6). 부하에서만 흔들리면 기다림을 결정적으로.
  - **건너뜀 · fixme**: 앞 시험 실패에 딸려 건너뛴 것이면 앞 실패를 고쳐 풀리는지 확인. fixme면 이미 만들어진 기능은 fixme를 풀고 통과시킨다. 정말 뒤 단계 기능이면 이유를 보고(지우지 않는다).
  - **단위 테스트만 · 테스트 없음**: 그 행 동작을 실제 화면으로 단언하는 E2E를 쓴다(행 태그 [ID]를 제목에). 기능이 없으면 만든다(목업대로). 만들 수 없으면(계약 · 뒤 단계 필요) 이유와 필요한 것을 보고.
- 범위: `e2e/**`(맡은 파일 · 새 파일) · `apps/web` · `apps/api` · `apps/worker` 중 맡은 행에 필요한 곳. **packages/** · 마이그레이션 · 목업은 바꾸지 않는다 — 필요하면 멈추고 ask.** 같은 시간에 다른 묶음 4개가 돈다 — 맡은 영역 밖 파일은 되도록 건드리지 않고, 공용 e2e 도우미(e2e/fixtures 등)를 바꿔야 하면 덧붙이기만.
- 검사(G1): `npm run typecheck` · `npm run lint` · 바꾼 앱의 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · api를 바꿨으면 `npm run test:integration` · **바꾸거나 만든 E2E 파일만** `npx playwright test <파일> --workers=1`. **trace:test · test:record 금지.** **메모리가 빠듯하다(여유 5GB 아래면 E2E를 기다렸다 돌린다).**
- 커밋은 묶음마다 나눠도 된다. 보고 → `worker_done`: 행별 결과(고침 · 새 E2E · 못 함+이유), 바꾼 파일, RED → GREEN, 명령별 통과 · 실패 · 건너뜀 수, 커밋 해시.

## 맡은 G6 실패 · 시험
- behaviors/model-g6b01.spec.ts:692 [BH-model-070] 사전 탭 검색창 포커스(toBeFocused)
- behaviors/model-g6b03.spec.ts:1189 [BH-model-189] ‘누를 점의 맨 위 요소 = 새 관계선’
- behaviors/model-g6b03.spec.ts:1869 [BH-model-174] ‘확정 직전까지 입력 칸이 열려 있음’
- behaviors/model-g6b07-b.spec.ts:909 [BH-model-508][501] ‘초점 = 동기화 묶음 제목(summary)’
- behaviors/model-p3cov.spec.ts:856 [BH-model-407] locator.click 10초 초과
- scenarios/s06-confirm-lock.spec.ts:541 [S-06][BH-model-529] ‘다음 작업 버전 v3(자동)’ → 뒤 건너뜀
- scenarios/s19-save-recover.spec.ts:317 [S-19][BH-model-503] toBeVisible 실패 → 10건 건너뜀(BH-model-504 ~ 507 등)
- model-p3cov 18건 건너뜀 중 P5 행(395 ~ 398 · 415 · 419 ~ 424 등)은 그대로 두고, P2 · P3 행만

## 맡은 행(ID | 단계 | 작업 | 상태 | 내용)
- S-06 | P2 | T-P2-604 | 실패 | 확정 신청 → DA → 최종 → 확정본 잠금, 결재 중 비결재선 연결 끊김 · 확정본으로
- S-19 | P2 | T-P2-706 | 실패 | 저장 실패 → 이동 → 복귀 → 복구(ERD 저장 규칙 3): 편집 중 저장 실패 · 연결 끊김 → 저장 표시 ‘브라우저에 보관됨’ → 다른 모델로 이동(보관 위
- BH-model-007 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 주소 · 진입 · 제출 사본(?snap=)을 그 문서를 볼 수 없는 사람이 열기 — 결재 중 · 반려 · 회수 모두 → 없는 문서(BH-model-006)와 같은
- BH-model-008 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 주소 · 진입 · 검토 중인 영역을 신청자 · 결재선이 아닌 사람이 열기 → 마지막 확정본을 조회 전용으로 보여 주고 버전 배지 ‘v<기준> 확정본’(확정본이 없
- BH-model-029 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 머리 · 저장 상태 · 편집 한 건이 저장소에 써진 뒤 → 첫 그림부터 ‘저장됨(서버) · HH:MM’(이 영역의 보관본이 있으면 ‘ · 보관본 있음’). 편집이
- BH-model-031 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 머리 · 저장 상태 · [다시 시도] 클릭 — 성공 → 다시 저장하고 토스트 ‘저장했습니다’, 상태 ‘저장됨(서버) · HH:MM’, 복구 사본 지움
- BH-model-048 | P3 | T-P2-406, T-P2-504, T-P2-603, T-P2-702, T-P3-503 | 테스트 없음 | 머리 · 내보내기 메뉴 · ‘공식 산출물’ 확인란 켜기(확정본이 있는 영역) → 표제란 미리보기(‘<시스템> › <영역> · <논리/물리/논리 · 물리 통합> E
- BH-model-053 | P3 | T-P2-406, T-P2-504, T-P2-603, T-P2-702, T-P3-503 | 테스트 없음 | 머리 · 내보내기 메뉴 · ‘[산출물]’ 링크 클릭 → outputs.html?area=<영역>(제출 사본이면 &snap=)으로 이동 — 테이블 정의서 · 준수검
- BH-model-070 | P2 | T-P2-406, T-P2-504, T-P2-603 | 실패 | 사전 패널(PN-32) · 캔버스 왼쪽 ‘사전’ 탭 · 사전 패널 [접기] 클릭 → 왼쪽 열(모델 트리)의 [사전] 탭이 열리고 검색창에 포커스(사전 패널은 트리
- BH-model-085 | P3 | T-P2-406, T-P2-504, T-P2-603, T-P3-104 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [사전 엑셀 일괄] 클릭 → excel-import.html로 이동
- BH-model-086 | P3 | T-P2-406, T-P2-504, T-P2-603, T-P3-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [용어 자동분석] 클릭 → 엔터티가 선택돼 있으면 term-wizard.html?area=<영역>&from=model&ents=<엔터티
- BH-model-130 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 캔버스 안내 띠 · 연결 끊김 · [다시 연결] 클릭 → 띠가 사라지고 접속자 표시 복귀. 끊긴 동안 편집이 없으면 ‘다시 연결했습니다 — 끊긴 동안 내 편집이
- BH-model-174 | P2 | T-P2-406, T-P2-504, T-P2-603 | 실패 | 캔버스 · 자동완성 · 확정 직전 실행 시점 확인에 걸릴 때 → 입력을 되돌리고(새 행은 삭제) 이유 토스트
- BH-model-189 | P2 | T-P2-406, T-P2-504, T-P2-603 | 실패 | 캔버스 · 관계선 · 관계선 클릭 → 엔터티 선택이 풀리고 우측 패널이 ‘관계’ 패널로 열림
- BH-model-407 | P3 | T-P3-015 | 실패 | 모델 트리 메뉴(모델 화면에서 실행) · ‘갱신 · 원본 v<n> 확정본으로’ → 엔터티 패널의 [원본 v<n>로 갱신]과 같음
- BH-model-491 | P3 | T-P2-406, T-P2-504, T-P2-603, T-P3-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 주소에 &then=std — 표준 맞추기 · 용어 자동분석 결과를 가지고(또는 없이) 도착 → 결과를 모델에 반영 · 저장한 뒤 곧바로 표준 맞
- BH-model-493 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 머리 · 처음 표준화 진행 띠 · 결재 중인 제출 사본을 볼 수 없는 사용자 → 집계도 띠도 보이지 않음(다른 화면과 같은 열람 판정)
- BH-model-499 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 머리 · 영역 화면 메뉴 · 결재 중인 제출본을 볼 수 없는 사람이 모델 · 표준 맞추기 · DDL · 산출물을 열 때 → ‘표준 맞추기’ 미준수 배지는 그 사람
- BH-model-501 | P3 | T-P3-015 | 실패 | 캔버스 안내 띠 · 논리 변경 대기 · [변경 보기] 클릭 → 모델 검증 패널이 열리고 ‘논리 · 물리 동기화’ 묶음 제목에 초점(게이트 A 안내 없이) — 묶음
- BH-model-503 | P2 | T-P2-406, T-P2-504, T-P2-603 | 실패 | 이동 가로채기 · 서버에 저장되지 않은 편집이 있는 채로 링크 · 트리 · 왼쪽 칸 · 영역 메뉴로 다른 화면에 가거나 탭을 닫을 때 — 브라우저 보관 성공 →
- BH-model-504 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 이동 가로채기 · 같은 상황 — 브라우저 보관도 실패(?failrecover=1), 링크 · 트리(Enter 포함) · 메뉴 · 전체 검색 어느 경로든 → 이동하
- BH-model-505 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 캔버스 안내 띠 · 복구 사본 · 이 영역에 이 사용자의 복구 사본이 있는 채로 열 때 → 띠 ‘서버에 저장되지 않은 편집이 이 브라우저에 있습니다(<시각> ·
- BH-model-506 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 보관본 비교 창 · [비교] 클릭 → ‘보관본 비교 — <시각> · v<n> 보관본 ↔ 지금 서버본 v<n>’ — 3자 비교: 보관 시작 때 서버본 ↔ 보관본 ↔
- BH-model-507 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 주소 · 진입 · ?recover=1(마이페이지 › 복구 사본 [모델에서 열기]) → 복구 띠에 초점을 두고, 잠긴 사본이면 적용 없이 지금 버전과의 비교 창을
- BH-model-508 | P3 | T-P3-015 | 실패 | 물리 보기(테이블 ERD) · 물리에 반영하지 않은 논리 변경이 있을 때 → 물리 보기는 마지막 [물리에 반영] 모델을 그림(app.js physicalModel
- BH-model-524 | P2 | T-P2-406, T-P2-504, T-P2-603 | 건너뜀 · fixme | 복구 사본 띠 · [비교] 창 · 서버 미저장 편집의 복구 사본이 있을 때 [비교] → 띠 · 토스트의 숫자 = 비교 창의 행 수(‘바뀐 항목 n개’). 행 선택
- BH-model-529 | P2 | T-P2-406, T-P2-504, T-P2-603 | 실패 | 머리 · 모델 편집 권한이 있는 계정으로 작업 버전을 열 때 → [확정 신청] 옆에 [작업 완료 표시](작업 완료면 [작업 완료 풀기]) 버튼. 조회 전용 · 결
- BH-model-538 | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 통합 보기 · 통합 보기에서 속성 이름 · 물리명만 길게(또는 짧게) 고칠 때(엔터티 수 · 속성 수 · 엔터티 이름은 그대로) → 노드 폭이 바뀐 만
