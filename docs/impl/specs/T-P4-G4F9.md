# T-P4-G4F9 G4 10회째 빨강 고침 — actor.test.ts [F-721] 행위자 헤더 대상 목록

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: contract(packages 시험 한 줄 — 조정자 허용)
- worktree t-p3-107, 브랜치 Jake0415/t-p4-g4f9(main 3a928d83). worktree-env는 하지 않아도 된다(DB 불필요).
- 모델 claude-opus-5-5 · medium · 회차 처음. 도구 · 운영 성격 — 수정 2회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 실패
- main G4: packages/domain/test/actor.test.ts:84 [F-721] — needsActorHeader 대상 쓰기 목록에 iamEndMySession · iamSetMyProfile(T-P4-203b가 연 내 세션 종료 · 내 프로필 저장)이 새로 들어와 기대 목록(9개)과 달라짐(받은 값 11개).
## 할 일
1. 두 연산이 행위자 헤더 대상이어야 하는지 확인: 서버(apps/api/src/iam/me.controller.ts)가 행위자 헤더를 검사하는지 · 같은 성격의 iamSetMyDelegation · authChangePassword와 같은 이유(다른 탭에서 계정이 바뀌면 새 계정 자료가 바뀜)인지. 맞으면 기대 목록에 두 이름을 정렬 위치에 넣고 주석 이유 줄을 갱신. 맞지 않으면(서버가 헤더를 안 보는데 계약만 대상) 고치지 말고 보고.
2. 기대 목록을 약하게(포함 검사 등) 바꾸지 않는다 — 전체 목록 비교 유지.
## 범위
packages/domain/test/actor.test.ts 만.

## 검사
- VITEST_MAX_FORKS=2 npx vitest run packages/domain/test/actor.test.ts · npm run lint. 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
판단 근거(서버 파일:줄) · 바꾼 줄 · 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
