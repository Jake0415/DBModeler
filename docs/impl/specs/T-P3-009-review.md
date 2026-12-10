역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-009.md, 결정 D-091(사전 계약 묶음) · D-073(적용 범위), docs/ux/mockups/dictionary.html · assets/app.js(사전 부분), docs/ux/01-design-guide.md
작업: T-P3-009 리뷰 — `git diff 707a3700..416b3a69`(009 커밋 f0f02205 · 858bda36 · 416b3a69만 — 907bb5a7은 007 병합, 707a3700은 008 생성 타입 가져오기라 제외). worktree t-p3-009. apps/web(pages/dictionary · dict-history/historyRules.ts · dict-grid 한 줄) + 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- 필터 팝오버(st · dg · fscope · fcha · since · flen · fdom · disc): cond.ts 읽기 · 질의 · 칩 · 초기화가 목업 동작과 같은지, 빈 값을 보내지 않는지, 008 계약(빈 값 400 · recent+cursor 400)과 맞는지.
- 빈 검색 최근 변경(BH-dictionary-031 · 032): sort=recent&src=org&limit=8, 안내 문구 · [전체 보기](all=1) · 기관 사전이 비면 공통 전체 — 목업 문구 · 동작과 같은지.
- 영문명 열 · 시스템 전용 배지(BH-213), 삭제 담기 영향 확인 창(usageSplit — BH-216) 문구 · 단추.
- 적용 범위 폼 · 신청 값(scope · targetSystem, 공통 = null 명시 — D-073), 같은 값 일괄 변경, 미리 검사 chg · decomp 약어 채움(F-373 · F-798 · F-409), 도메인 신청 dataType · groupId.
- 이력 fromDetailHistory 생성 타입 · origin · pub, ‘(빈 문자열)’ · ‘(NULL)’.
- 권한: dict.request 없을 때 숨김 · 흐리게+이유가 PERMS와 맞는지.
- 기존 시험 기대값을 바꾼 곳(빈 주소 → ?all=1, st 예 → ret, ‘전체 사전’ 문구, dict-page 픽스처)이 목업 근거인지 — 단언 약화가 아닌지.
- **조정자 판단(지적하지 않음)**: E2E fixme 해제는 008 병합 뒤 별도 회차. classId(DictCheckClass에 id 없음) · 머리 ‘제정 n차(공표)’ 배지 · F-953(model DictTab)은 계약 · 다른 작업 몫. typecheck가 main dist를 보는 환경 문제.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3009-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
