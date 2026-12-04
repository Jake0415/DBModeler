역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md
작업: T-P1-19 병합 보완 — main(994b566) `npm run ci`에서 scripts/test/prod-edge.test.ts 12건 실패
난이도: L1
모델 · effort: claude-opus-5-5 · medium   회차: 병합 보완(회차 안 셈 — 줄 끝 환경 의존)
이어받기: worktree t-p1-19(브랜치 Jake0415/t-p1-19). **먼저 `git merge origin/main`**(main에 T-P1-19가 이미 병합됨 994b566 — 그 위에 고침).
권한 영향: 없음.

원인(조정자 진단): main 체크아웃(D:\project\DBModeler, core.autocrlf)은 infra/nginx/*.conf를 **CRLF**로 꺼낸다(`git ls-files --eol`: i/lf w/crlf, web-entrypoint.sh만 eol=lf). prod-edge.test.ts의 `mutate`(25줄)가 LF 여러 줄 문자열(예 `proxy_buffering off;\n            proxy_cache off;`)로 바꿀 곳을 찾아 ‘바꿀 글이 없습니다’로 12건 실패(add_header · API 제한 · collab 502 · index 캐시 · SSE 버퍼링 · SSE/WS 시간 제한 · WS 업그레이드 · 업로드 상한 · 요청 ID · 오류 로그 수준 · 해시 캐시).

할 일:
1. `.gitattributes`에 `infra/nginx/** text eol=lf`(컨테이너 안 설정 — LF가 맞음)를 넣고, 정적 검사 · 시험이 읽는 nginx · compose 등 설정 파일 읽기에서 CRLF를 LF로 정규화(시험 하니스 또는 lib 읽기 함수 — 검사 내용은 바꾸지 않음). 둘 다 한다(이미 CRLF로 꺼낸 체크아웃에서도 통과해야 함).
2. scripts/test 안 다른 여러 줄 문자열 대조가 같은 줄 끝 의존인지 찾아 같이 고친다 — 목록 보고.
3. 확인: 이 worktree에서 해당 파일을 일부러 CRLF로 바꾼 상태(예: `unix2dos` 또는 node로 변환, 확인 뒤 되돌림)에서 `npx vitest run scripts/test` 통과 → `node scripts/prod-compose-check.mjs`는 필요 없음(설정 내용 같음) → trace:test → test:record(회차 인자 1, 기록 md 맨 위 · 커밋 메시지에 ‘수정 1 병합 보완 — 회차 안 셈’).
금지: 검사 판정 내용 변경 · main · D:\project\DBModeler 쓰기 · 잠금 파일.
완료 보고: 고친 곳(파일:줄) · 찾은 줄 끝 의존 목록 · CRLF 상태 실행 결과 · G1 요약 · 커밋 SHA.
