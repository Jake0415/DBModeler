역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F02.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md · D-057*.md(표준 판정 출처), 목업 docs/ux/mockups/model.html + assets/app.js(목업 = 사양)
작업: T-P2-G6F02 리뷰 — 범위 `54862e0...8d1d922`(worktree t-p2-g6f02, 브랜치 Jake0415/t-p2-g6f02). FE L3: 모델 검증 패널 · 확정 신청 패널(model-confirm) — 검증 입력 보충(host.ts checkInputOf) · 중복 신청 알림 · [관계 열기] · xDiff · fkCand 경고(modelCheckPort docOnlyItems) + ModelPage 연결 줄.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 판정 일치: 화면이 문서를 model-doc `liveItems`로 다시 읽어 표준 표시(s · reqDoc · exReason)를 보충한다 — 서버 판정(stdJudge, D-057: 문서 항목 일치까지 확인)과 화면 판정이 어긋나 **서버가 막을 신청을 화면이 ‘신청 가능’으로 보이거나, 서버가 받을 신청을 화면이 막는** 길이 있는지. ‘s = req + reqDoc이면 문서 확인 없이 신청 중’이 만드는 차이.
- 권한: `model.confirm.request` 등 PERMS 이름 그대로 숨김 · 흐리게 + 이유, 조회 전용 · 권한 없는 계정에서 신청 · 예외 기록 쓰기 경로와 서버 요청이 나가지 않는지, 중복 신청 알림을 위해 버전 목록을 다시 읽을 때 **볼 수 없는 문서 번호**가 화면에 새지 않는지.
- 자료 안전: 신청 요청의 멱등 키 · 409 처리(같은 키 유지 · 결과 모를 때) · 두 번 누름 · 늦은 응답이 최신 상태를 덮는 길. 문서가 바뀔 때마다 전체를 한 번 더 읽는 비용(300 엔터티)과 구독 해제.
- 화면에서 더한 경고(xDiff · fkCand): 서버 422 항목과 달라 신청 가부를 바꾸는지(경고만이어야 함).
- ModelPage.tsx 연결 줄(1055 ~ 1071 + compbar ReviewStat)이 승인 범위(confirmHostOf · onFocus · onOpenPanel · onOpenRelation · #b-review)를 넘는지 · model-flowband.test.ts 143줄 단언 변경(`stdCalls[0]` → toContain)이 기대를 약하게 만들었는지.
- 시험 강도: 새 단위 시험 5건 · 앞 커밋(41a99e6)의 시험이 통과만 하는 시험이 아닌지.
- 조정자가 이미 아는 것(지적하지 않음): docView.ts가 표준 표시 칸을 읽지 않음(model 폴더 — 쓰기 범위 밖이라 host에서 보충) · 같은 버전 재신청 응답 CONFLICT_DUPLICATE + docId는 BE(G6F10) · 525 물리 기준(sync) 입력 없음(P3 묶음) · 343 캔버스 속성 행 선택(G6F01 쪽) · 450 정책 화면 · 370 표 보기(G6F08) · 453 원인 미확정 — **원인이 보이면 줄을 짚어 달라(참고)** · E2E 일부 판정 없음(메모리).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPG6F02-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
