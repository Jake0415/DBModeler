역할: collab
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 원래 지시서 docs/impl/specs/T-P1-14.md · 수정 1 지시서 T-P1-14-fix1.md
작업: T-P1-14 수정 2 — 늦은 거부 묶음의 부분 저장 · 방송 0(TP114-12) · 참가자당 활성 연결 하나로 교체 입증(TP114-02) · DDL 대상 대조가 호출자 값으로 우회되지 않게(TP114-05)
난이도: L4
모델 · effort: claude-fable-5-2 · max (L4 수정 2)   회차: 수정 2
기준 문서: 설계 docs/arch/01-backend-architecture-v1.md §13.1(‘거부의 뜻’ 1 · 2) · §13.6
범위(쓰기 허용 경로): `spikes/collab-pin/**`만(수정 1과 같음)
의존 · 이어받기: 같은 worktree t-p1-14 · 브랜치 Jake0415/t-p1-14 · 직전 검토 SHA 16826f9. 이 worktree DB만 쓴다.
권한 영향: 없음(스파이크)
추적 ID: 없음

앞 회차(재리뷰 1 — Astra xhigh, 막는 지적, 채택):
- [TP114-12] 높음 · src/collab.ts:243 — 늦게 거부한(late) 메시지에 섞인 독립 편집이 **저장되고 다른 참가자에게 방송된다**. test/partial.test.ts:294가 그 추가 저장 행과 상대 수신을 기대하고 있다(시험이 잘못된 동작을 고정함). 설계 §13.1 ‘거부의 뜻’ 1 · README.md:58과 충돌. 고칠 것: 실제 문서에 적용하기 **전에** 묶음 전체를 검증하고(작업용 사본 · 트랜잭션 등 방법은 자유), 거부되면 그 묶음에서 **추가 저장 0 · 방송 0 · ACK 0**. 시험을 거부 = 저장 · 방송 모두 0으로 바꾸고, 의존이 모두 갖춰진 혼합 묶음 대조군(받음)은 유지.
- [TP114-02] 미해결 · 높음 · src/scenario.ts:206 — 같은 세션으로 새 연결을 열지만 기존 편집 연결이 277행까지 살아 있어 ‘거부 편집을 떼고 서버본을 다시 받은 연결로 교체’를 입증하지 못한다. 고칠 것: 복구 사본을 보관한 뒤 **기존 provider를 닫고**, 참가자당 **활성 연결이 정확히 하나**인 상태에서 그 연결의 해시 = 고정 해시를 단언(서버 측 연결 수로도 대조). 기존 연결을 닫지 않으면 실패하는 변형 확인.
- [TP114-05] 미해결 · 높음 · src/db.ts:49 · 65 — DDL 함수에 `expectedDb`를 넘기면 배정 기록(`assignment()`)을 건너뛰고 호출자 값만 대조한다(보호 우회). 고칠 것: DDL 함수 **안에서** 배정 기록을 읽어 대조(호출자가 대상 이름을 덮어쓸 길 없음). 시험은 배정 기록 · 연결이 돌려주는 DB 이름(current_database 흉내)을 바꿔 거부를 확인.
- 고치지 않음(후속): [TP114-13] 공용 검산의 응답 뒤 전송 · 거부 하한 → F-131 · [TP114-14] bench 종료 판정에 재시작 · 재생 결과 포함 → F-132 · [TP114-15] 늦게 거부된 키가 복구 사본에서 빠짐 → F-133(단 TP114-12를 고치며 같은 경로를 건드리면 함께 고쳐도 된다 — 보고에 적는다) · [TP114-16] README 150건 결론 범위 · [TP114-17] README RESTRICT 보호 범위 문구 → F-134 · [TP114-18] 낮음 · 시험에 실제 계정명 → F-135(가상 이름으로 바꾸는 것은 허용 — 한 줄 수정이면 함께).

완료 기준:
- 회귀 시험 RED → GREEN(위 세 지적 · 변형 확인 보고) · (spikes/collab-pin) `npm run typecheck` 0 · `npm test` 3회 통과 · 실패 0 · 건너뜀 0 · 불안정 0 · `npm run bench` 0 + result.json · README 숫자 갱신(바뀐 숫자만)
- 루트 `npm test` main과 같은 결과 · `spikes/collab-pin/` 밖 변경 0 · 스키마 spike_collab 정리 확인
- 커버리지 80% · G1 요약: 해당 없음(스파이크 — 원래 지시서와 같음)
검증 명령: (spikes/collab-pin) npm run typecheck · npm test · npm run bench · (루트) npm test
금지: 범위 밖 파일 · 루트 package.json · lock · apps/* · packages/* · docs/* · main 병합/push · 개발 DB(neodb)나 다른 worktree DB
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 바뀐 숫자 표.
Placement: this machine (local), the user named it.
