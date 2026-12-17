# T-P6-R02-fix1 이어서 — 앞 작업자가 사용 한도로 멈춤(2026-12-17)

- 앞 작업자가 사용 한도로 끊겼다. worktree에 앞 작업자의 커밋 · 커밋 전 변경이 남아 있다. **처음부터 다시 하지 말고** `git log --oneline main..HEAD` · `git status` · `git diff`로 한 일을 확인해 이어서 마친다.
- **원래 지시서의 시작 단계(`git checkout -B ...` · `worktree-env.ps1 -Reset -Seed`)는 다시 하지 않는다** — 브랜치 · 작업 DB · 남은 변경을 그대로 쓴다(브랜치를 main으로 되돌리면 앞 작업이 사라진다). 환경이 깨져 있으면 `worktree-env.ps1`(-Reset 없이)만.
- 회차 · 모델은 원래 지시서 그대로(이어서는 회차로 세지 않는다). 보고에 '이어서 받음 — 앞 작업자가 남긴 것 / 내가 한 것'을 나눠 적는다.

# T-P6-R02 수정 1 — 리뷰 1 높음 2건(asDrawn 준비 방식 · LG-R04 Esc 경로)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃의 node_modules 링크 · packages dist를 바꾸지 않는다. 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(지난 회차에 4.8GB에서 시작했다 — 다시 하지 않는다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 역할 시나리오 QA(docs/impl/roles/scenario-qa.md) — e2e/behaviors/req-g6b16-b · c.
- worktree t-p3-102, 브랜치 Jake0415/t-p6-r02(마지막 커밋 c4a81b06). main 병합은 하지 않는다.
- 모델 claude-opus-5-5 · medium · 회차 **수정 1**.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 리뷰 1 결과
docs/impl/reviews/T-P6-R02-review.md(gpt-6.2-sol · medium). 이전 지시서 docs/impl/specs/T-P6-R02.md, 결정 D-180.

## 고칠 것(막는 실패 — 이 둘)
1. **asDrawn 준비**: 가져온 속성의 `s` · `term`을 지워 만든 상태는 일반 입력(용어를 고르면 s='ok' + term, 이름만 입력하면 s='unreg' — apps/web/src/pages/model/ModelPage.tsx:1076)과 다르다. D-180 결정 2대로 **화면에서 용어를 고르지 않고 이름을 입력해 그려 넣거나, 조합 이름(분해 ok · 사전 용어 있음)으로 준비**해 실제 판정이 T-HAVE(사전에 있음)에 도달하게 한다. asDrawn처럼 상태를 직접 지우는 도우미는 없앤다. 적용 전후 단언은 그대로.
2. **LG-R04 관계 추가**: Esc로 메뉴를 닫은 뒤 관계 도구가 남아 있어야 통과하는 시험은 목업(model.html:2161 · 2313 — Esc는 메뉴를 닫고 선택 도구로 돌아감)과 맞지 않다. 관계 메뉴에서 기본값 `1:N 비식별`을 **명시적으로 고른 뒤** 부모 · 자식을 누르는 경로로 바꾼다.
   - 덧붙여 확인만: 제품에서 Esc 뒤에도 관계 도구가 남는지 재현해 보고(목업과 다르면 제품 결함 후보 — 고치지 않고 재현 단계와 함께 보고).

## 범위(쓰기 허용)
e2e/behaviors/req-g6b16-b.spec.ts · req-g6b16-c.spec.ts(+ 이 두 파일만 쓰는 도우미). 금지: 그 밖 전부.

## 제출(G1 — 고친 범위만)
npm run typecheck · npm run lint · `npx playwright test e2e/behaviors/req-g6b16-b.spec.ts --workers=1` · `npx playwright test e2e/behaviors/req-g6b16-c.spec.ts --workers=1` — 통과 · 실패 · 건너뜀 수. 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · Esc 재현 결과 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
