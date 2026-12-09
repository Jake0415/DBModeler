역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c.md(## 할 일 · ## 권한), 목업 docs/ux/mockups/model.html의 #work-done · 머리 배지, docs/ux/mockups/system.html의 영역 카드 배지 · 상태 칩(목업 = 사양) — assets/app.js의 같은 동작은 Grep으로 줄을 찾아 그 부분만
작업: T-P2-G6F12c 리뷰 — worktree t-p2-g6f12c. **커밋 `303609b9` 하나**(`git diff 42a5fa5d..303609b9` — apps/web/src/pages/model/workRules.ts(새) · ModelPage.tsx · ModelHead.tsx · pages/system/areaRules.ts · SystemPage.tsx + 시험 6파일).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **목업 일치**: 모델 머리 배지(‘v<n> · 작업 전 / 작업 중 / 작업 완료’ · 잠금 배지) · #work-done(표시 · 풀기 · 확인 창 문구 · 편집 시작 확인) · 시스템 홈 영역 카드(배지 · 칩 6개 이름 · 순서 · `?ws=` · 테이블 수 · 담당 이름 · 신청일)가 목업 문구 · 순서와 같은지. 작성 상태 판정이 **한 함수**(workRules · areaRules)에서 나오는지(화면마다 따로 추정하는 곳).
- **권한(보고의 권한 표)**: #work-done이 model.edit 없음 · 담당 범위 밖에서 숨김, 사용 중지 영역은 흐리게 + aria-disabled + 이유, 결재 중 · 확정 · 사본 · 세션 잠금에서 버튼 없음 — PERMS 판정(canUser)으로 정하는지, 서버 403 · 409(LOCK_HELD · CONFLICT_STATE) 처리. 계정이 바뀌었을 때(D-056) 앞 계정의 작성 상태 · 확인 창이 남는 길.
- **쓰기**: 작업 완료 · 풀기 요청(PUT work)의 멱등 · 중복 클릭 · 실패 뒤 화면 상태 되돌림, 감사에 잘못된 종류가 남는 길(작업자는 ‘작업 시작’을 화면이 대신 부르지 않기로 함 — 그 판단이 맞는지).
- **시험**: 고친 기존 시험 3건(model-page · model-confirm-wire ‘v3 작업 중’, system-page edit = 작업 중)이 FB-3 목업에 맞춘 것뿐인지(기대를 약하게 만든 곳), 새 시험이 문구 · 숨김 · 흐림 이유를 결과로 단언하는지.
- 조정자가 아는 것(지적하지 않음): BH-model-528 툴팁 · 531 알림(F-716 — 서버 몫) · BH-system-076 · 077(확정 때 다음 버전 자동 생성 — G6F10이 제거 중, 문서 번호 칸 — 계약 G6F18) · 확인 창 준수율 ‘—’ · model-confirm 배지 문구(G6F02 뒤) · Orca 브라우저 나란히 비교 안 함.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 보고는 50줄 이내(접두 TPG6F12C-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
