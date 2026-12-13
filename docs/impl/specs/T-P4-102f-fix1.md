# T-P4-102f 수정 1 — 리뷰 1 높음 3

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-110, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 be. 모델 claude-opus-5-5 · medium. 지시서 D:/project/DBModeler/docs/impl/specs/T-P4-102f.md 그대로(범위 · 금지 같음). 리뷰 결과는 아래(리뷰 기록은 조정자가 main에 남긴다).

## 고칠 것
- **TP4102f-01(높음)** apps/api/src/org/admin-requests.service.ts:369 — 요청 뒤 사용자 이름이 바뀌면 거절 · 승인 시도 stale 처리의 감사 대상에 요청 당시 이름이 남는다. 목업 settings.html:744 · 745는 처리 시점의 u.name을 기록한다.
  - 같은 트랜잭션에서 현재 이름을 읽어 감사 대상에 쓰고, 요청 당시 이름은 변경 내역(detail)에 남긴다.
  - 시험: 요청 → 이름 변경 → 거절 · stale 승인 → 감사 대상 = 현재 이름.
- **TP4102f-02(높음)** apps/api/src/audit/kinds.ts:69 — 새 프로필 결정 감사 이름이 종류 매핑에 없어 감사 로그 ‘설정’ 필터에서 빠진다(목업 audit.html:62는 설정으로 분류).
  - 감사 이름을 설정 종류 set에 등록하고, 필터 결과에 들어가는지 시험한다.
- **TP4102f-03(높음)** apps/api/test/org/admin-decision-audit.test.ts:10 — 승인 · 거절 추적 ID가 뒤바뀜. BH-settings-157 = 승인, BH-settings-158 = 거절(docs/impl/trace/behaviors/settings.json:2159 · 2174).
  - 단위 시험 제목과 apps/api/test/integration/org.test.ts:273 · 314의 주석을 바로잡는다(D-094 §6 — 태그를 지우지 말고 맞는 것으로).

## G1
- 임시 tsconfig로 tsc(방법 적기) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/org apps/api/test/audit` · 바꾼 통합 시험 파일(org).
- 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 1`.
