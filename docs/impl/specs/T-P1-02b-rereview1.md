역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-02b 재리뷰 1 — 수정 1(가드 · 내보내기 같은 읽기 함수 · Fastify 실제 등록 라우트 대조 · 감사 목록 id 문자열) 확인
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-02b-fix1.md(main — worktree에 없으면 `git show main:docs/impl/specs/T-P1-02b-fix1.md`) · docs/arch/05-api-contract.md §1 · §1-1 · §4-1
검토 대상: worktree t-p1-02b(브랜치 Jake0415/t-p1-02b) · 범위 88cf849..1081981(직전 검토 SHA 88cf849)
바뀐 파일: apps/api/src/auth/{perm-meta,guards,auth.controller}.ts · apps/api/src/main.ts · apps/api/src/openapi/{routes,document,schemas}.ts · apps/api/openapi/openapi.json · apps/api/test/{openapi,route-contract}.test.ts · docs/impl/test-runs/20261202-2037_T-P1-02b_수정1.*
명령: `git diff 88cf849..1081981`
추적 ID: 없음

앞 회차 지적: [TP102b-01] 가드 · 내보내기 해석 분리 · [TP102b-02] 손 조합 라우트 · [TP102b-03] AuditEvent.id 숫자. 구현자: 키 · 데코레이터 · readPermMeta를 perm-meta.ts로 옮기고 AppGuard가 그 결과로 판정(판정 조합 8종 × 3 상황 시험), x-perm 단일 값 고정(배열 경로 삭제) · @SessionOnly 누락은 별도 이유 · Fastify onRoute로 실제 등록 라우트 수집 + 양방향 대조(제외 = healthz · readyz 명시 목록 + GET 경로의 자동 HEAD) · MetadataScanner로 상속 핸들러 · 감사 목록 id String() 직렬화 · main.ts configureApp로 정리(동작 같음).

볼 것: ① 01 ~ 03 해결 여부 — 특히 **가드 판정이 정말 그대로인가**(권한 영향 없음 주장: 공개 · 권한 id · 세션 · 변경 전용 세션 조합, 컨트롤러 수준 메타데이터 우선순위) · 제외 목록이 넓어 실제 라우트를 숨기지 않는가(HEAD 제외 조건) · preview init에서 등록 라우트가 실제 서버와 같은가(main.ts configureApp 공유 여부) ② main.ts configureApp 변경이 쿠키 · 접두어 · 보안 설정 동작을 바꾸지 않았는가 ③ id 문자열 직렬화가 다른 필드를 바꾸지 않는가 ④ 고친 부분의 새 문제 · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · api:export 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP102b-, 04부터). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
