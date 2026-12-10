역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-001.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-092-p3-start.md(덧붙임 2), D-077, followups F-721 · F-723
작업: T-P3-001 리뷰 — `git diff main...Jake0415/t-p3-001`(끝 커밋 c8aee24b, 26 파일). worktree t-p3-001.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(계약 — 보안 · 세션)
- **행위자 확인 계약이 F-721(치명)을 실제로 막는가**: 쓰기(POST · PUT · PATCH · DELETE)에 X-NeoDB-Actor 필수 · 없거나 다르면 409 SESSION_ACTOR_MISMATCH. 제외 목록(authLogin · authLogout)이 맞는지, authChangePassword를 대상으로 둔 판단이 맞는지, 빠진 쓰기 operation이 없는지(조각 9개 · 29개 — open-operations.json · 모든 쓰기 경로 대조).
- **409 선택 · 문구**: 401 · 403과 섞이지 않는지(화면 처리 · 기존 오류 코드 규칙), detail에 계정 id가 없는지(정보 노출), 문구 규칙(TP103-01 ‘다른 탭’ 금지).
- **판정 함수**(needsActorHeader · judgeActor · isActorId): 대소문자 · 공백 · 길이 경계, 헤더 여러 개 · 빈 값, 002(BE)가 그대로 쓸 수 있는 모양인지.
- **공용 클라이언트**: 요청마다 actor를 다시 읽는지(계정 바뀜 뒤 옛 값 붙지 않음), GET · HEAD · 제외 operation에 안 붙는지, FormData 경로(actorHeaders) 빠짐.
- **계약 검사 C14 · 서버 문서 분기(D-092 덧붙임 2)**: 끄는 분기가 서버 문서 입력 한 곳뿐인지, 다른 입력에서 우회할 길이 없는지, cli.test 고정. 병합 뒤 api:export · api:generate 두 줄은 조정자가 맞춤(지적 아님).
- 단위 시험 RED→GREEN 증거 · F-723이 시험으로 고정됐는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3001-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
