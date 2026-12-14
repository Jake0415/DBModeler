# T-P4-G6S7 수정 3 — 재리뷰 2 높음 R02(일부 고침) 마무리

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-104, 브랜치 Jake0415/t-p4-g6s7(704ab230 위). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 Codex gpt-6.2-astra · high · 수정 3(D-153 — 수정 3 ~ 5 구현은 Astra).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지. Codex 업데이트 안내는 받지 않는다.
- Orca 명령(worker_done)이 EPERM이면 무시하고, 마지막에 이 대화에 보고를 텍스트로 남긴다(조정자가 읽는다).

## 고칠 것(이 한 건만 — 시험 먼저 → RED → 고침)
- R02 남은 부분: apps/web/src/pages/settings/org/OrgTab.tsx:316 — 탭 전환이 화면에 반영된 뒤 useEffect 정리 전에 확인 응답이 오면 이전 요청이 저장을 시작한다. 언마운트 세대 증가를 useLayoutEffect 정리(또는 확인 응답 처리 시 마운트 여부 · 세대를 동기 검사)로 옮겨 그 틈을 없앤다. 이 순서(화면 전환 커밋 → 확인 응답 → 정리)를 재현하는 회귀 시험을 넣는다(RED 증거).
- 다른 동작은 바꾸지 않는다(R01 잠금 · 정상 저장 · 두 번째 저장 그대로).

## 범위(쓰기 허용)
apps/web/src/pages/settings/org/* · apps/web/test(설정 org 시험).

## 금지
packages/* · apps/api · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · git push.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2) · E2E p4-g6s4-settings-org --workers=1. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + gpt-6.2-astra high · 수정 3. 끝에 worker_done(안 되면 텍스트 보고).

## 재리뷰 2 원문
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  R01 고침 · 사용자 확인과 저장 중 사유 입력을 잠가 화면의 사유와 저장 요청에 담기는 사유가 일치한다.
  R02 일부 · apps/web/src/pages/settings/org/OrgTab.tsx:316 탭 전환이 화면에 반영된 뒤 useEffect 정리가 실행되기 전에 확
  인 응답이 오면 이전 요청이 저장을 시작한다. React Router 재현에서 확인했다. 언마운트 시 useLayoutEffect 정리에서 세대를
  올리고 이 순서를 회귀 테스트에 추가한다. 근거 docs/impl/trace/behaviors/settings.json:51.
  ① 확인 실패 시 입력 잠금이 풀린다. 저장 실패나 취소로 닫힌 사유 창을 다시 열면 입력할 수 있다.
  ② 같은 화면에서는 세대가 유지되어 첫 저장과 두 번째 저장 모두 진행할 수 있다.
  ③ 현재 화면의 401 처리와 다른 API 경로의 401 처리는 유지된다. R02의 타이밍에서는 떠난 화면의 401도 로그인 이동을 일으킬
  수 있다.
  검증 · 지정 Vitest 2건 통과. R02의 타이밍은 별도 재현에서 확인했다.

