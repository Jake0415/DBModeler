# T-P4-G6R 이어서 — s10 ③ 기대 문구 판정 반영 + s10 파일 전체 통과

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만)
- worktree t-p3-108, 브랜치 Jake0415/t-p4-g6r(e5b5b07c 위에 이어서). 다른 브랜치로 checkout하지 않는다.
- 모델 claude-opus-5-5 · medium · 회차 처음(이어서 — 조정자 판정 반영).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 조정자 판정
- e2e/scenarios/s10-delegation.spec.ts ③의 대리 승인 기대 문구 ‘최종 승인’은 낡았다. 사양은 목업 docs/ux/mockups/approvals.html 905줄 근처(STEP_ROLE.final = ‘기관 담당자 승인 (대리 — …)’)이고 T-P4-207b(2fd837f7)가 서버를 그 문구로 맞췄다(F-1465). 시험 기대값을 목업 문구로 바꾼다.
- 감사 화면 행 문구가 목업 audit.html · assets/app.js 감사 부분과 다른 위치(다른 문구)라면 그 위치는 그 목업 문구를 기대한다. 목업끼리 서로 다르거나 서버가 목업과 다르면 고치지 말고 보고.
- 단언을 약하게 하지 않는다(포함 검사로 바꾸지 말고 문구 전체). 제품 코드 수정 금지.

## 검사
- npx playwright test e2e/scenarios/s10-delegation.spec.ts --workers=1 — 파일 전체(뒤 6개 포함) 통과 · 실패 · 건너뜀 수. 실패가 이번 문구 밖이면 원인(제품 · 시험 · 환경)과 함께 보고. npm run lint.

## 보고 → worker_done
바꾼 줄 · 목업 근거 줄 · s10 전체 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium.
