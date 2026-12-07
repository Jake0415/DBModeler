역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-405.md, 결정 docs/impl/decisions/D-033-final-model-toggle-immediate.md
작업: T-P2-405 리뷰 — 범위 `main...c1d269c`(worktree t-p2-405, FE 시스템 홈 SC-30 · 설정 › 시스템 SC-41). 404 생성물(cb20f8b · 3da6722)은 main에 이미 있음 — 보지 않는다.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 목업 docs/ux/mockups/system.html · settings.html(+ assets/app.js 해당 부분)과 화면 동작이 맞는지 — 작업자가 덮었다고 한 BH(system 001 ~ 032 · 051 ~ 053 · 076 · 077, settings 001 · 045 ~ 070 · 075) 표본 확인.
- 권한: packages/rules PERMS — model.view · settings · area.create(역할 없음 = 숨김, 담당 밖 = 흐리게 + 이유 툴팁 · 누르면 토스트) · area.info. /settings#sys 403 이동, 시스템 탭이 settings 권한일 때만.
- 계약(catalog 조각 · 생성 타입)대로 요청 · 응답을 쓰는지, 가짜 catalog 서버(test/catalogServer.ts)가 계약 모양과 맞는지(실제 404 응답과 어긋날 위험).
- 주소(?system · ?area · act · #new) 왕복 · 반복 갱신 없음, 오류(400 · 403 · 409 · 500) 처리, 이름 중복 · 빈 이름 · 바뀐 것 없음 검사, DBMS 고정(PATCH에 dbms 없음).
- 계약에 없는 칸('—')과 W1 밖 행(area.manage · 보관함 · P4)을 만들지 않은 것은 지적하지 않는다. 최종 승인 끄기 바로 저장은 D-033 — 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2405-). outcome: 막는 실패 0이면 succeeded. 보고 전송
