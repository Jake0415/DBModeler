역할: fe + qa
먼저 읽기: docs/impl/roles/_common.md, 원 지시서 docs/impl/specs/T-P3-G6F5.md, 리뷰 docs/impl/reviews/T-P3-G6F5-review.md, 결정 docs/impl/decisions/D-121-p3-g6f-decisions.md, 목업 outputs.html 135 ~ 138 · dictionary.html 648 ~ 674
작업: T-P3-G6F5 수정 1
난이도: L3   모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: t-p3-112(브랜치 Jake0415/t-p3-112, bf9b7d2f). env는 이미 있다(DB가 깨졌을 때만 worktree-env.ps1 -Reset -Seed -TestAccounts).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 범위: apps/web · e2e · apps/web/test. apps/api · packages는 바꾸지 않는다(필요하면 ask).

## 할 일(리뷰 1 높음 — 기각 06 · 07은 D-121, 01은 후속)
제품
1. G6F5-02 OutputsPage.tsx:344: 결재선에서 빠져 **사본 열람만 거절**된 경우와 **out.export 권한 회수**를 구분한다(응답 코드 · 사유). 권한 회수면 현재 계정 정보를 다시 읽어 버튼을 다시 판정한다(목업 135 ~ 138 문구). 단위 + E2E.
2. G6F5-03 outputsRules.ts:80: 완료 문서로 열면 선택지가 ‘검토용(결재 중)’으로 보임 · snap 없는 주소에서 열람 가능한 결재 중 사본이 빠짐 → 서버 기준 상태 · 문서 정보로 선택지를 만든다. E2E 326행의 ‘문서명 빠진 확정본 한 건’ 기대를 목업대로(결재 문서 없는 확정본 · 여러 확정본) 고친다. 이전 확정본 목록이 서버에 없으면 그 부분은 F-1268로 남기고 보고.
3. G6F5-04 RequestPanel.tsx:386: 분석이 새로 시작되면(이름 바꿈 · 되돌림 · 같은 바구니 행 다시 편집) 1음절 후보 확인값을 초기화한다.
4. G6F5-05 RequestPanel.tsx:402 · 413: 사전 문맥 없이 서버 미리 검사가 1음절 의심 분해를 돌려줘도 F-798 후보 확인 절차(자동 채움 안 함 · 확인 전 담기 막음)를 적용한다.
시험(D-094 §6 — 태그 단 시험은 그 행 동작을 실제로 단언)
5. G6F5-08 term-wizard 025 · 026: 대안 라디오를 실제로 바꿔 판정이 달라지는 자료 + 알려진 감점 조건의 정확한 점수.
6. G6F5-09 term-wizard 082: 두 행 선택 가능한 자료에서 개별 체크 · 저장 · 복원 · ⑤ 독립 반영을 건너뜀 없이 단언.
7. G6F5-10 term-wizard 059 · 069: 행이 지정한 문구 · 후속 동작을 단언(059 중복 신청 안내만 인정 · 069 현재 사용자명 · 새로고침 문구 · 버튼). 제품이 셸 공통 문구(D-077)라 069 문구를 맞출 수 없으면 069 태그를 떼고 보고.
8. G6F5-11 outputs 014: 개인정보가 있는 열(암호화 · 출처)을 단언. 용어 사용 현황 · 모델 검토 · 변경 이력 미리보기는 제품에 자료가 없으니(F-1268) **014 태그를 떼거나** 단언 가능한 카드로만 범위를 좁혀 보고.
9. G6F5-12 outputs 012 · 032: 기대 열 목록을 자르지 말고 전체 열 단언 · 032는 특수문자 시트 · 최근 목록 · 토스트 파일명을 건너뜀 없이 단언.
- **원칙**: 행 동작을 다 단언할 수 없으면 느슨한 태그를 남기지 말고 태그를 떼고 그 행을 ‘못 덮음’으로 보고한다.

## 검사(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험>` · E2E: term-wizard-g6f5 · outputs-g6f5 · dictionary-g6f5(파일 하나씩 --workers=1). 명령마다 통과 · 실패 · 건너뜀 수. trace:test · test:record 금지.

보고 → worker_done: 항목별 결과, 뗀 태그 목록, 바꾼 파일, RED → GREEN, 수, 커밋 해시.
