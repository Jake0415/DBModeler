역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-603x.md, 목업 docs/ux/mockups/model.html 486 ~ 497줄(머리 확정 신청 버튼 · .cb-n · #pn-check)
작업: T-P2-603x 리뷰 — 범위 `b38d9dc...44eab9a`(worktree t-p2-603w, 브랜치 Jake0415/t-p2-603w). FE L2: 화면 모델 검증 포트(modelCheckPort)를 @neodb/rules modelCheck에 연결(judge 없음) · 막음 n > 0이면 ‘확정 신청 <n>’ → #pn-check.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 입력 변환: liveItems + toDdlExtra → modelCheck 입력이 서버(602 확정 신청 검증)와 같은 규칙 · 정책(defaultCheckPolicy)인지. 서버와 화면 판정이 어긋나 신청 가능/불가가 뒤집힐 위험.
- 머리 버튼: 막음 0 · n 전환, 빈 작업본 흐리게, 권한(model.edit 없음 · 잠금 · 결재 중)일 때 기존 흐리게+이유가 유지되는지. aria-label.
- 다시 계산: 문서 변경 때만(useMemo 의존) — 오래된 결과가 남지 않는지.
- 시험 강도: 동료 편집 반영 · 422 detail.items 경로가 실제 동작을 단언하는지.
- 조정자 결정(지적하지 않음): 화면 표준 판정 미리보기 없음(F-596, 표준 차단은 서버 422 → #pn-check). 대형 작업본 성능 측정 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2603x-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
