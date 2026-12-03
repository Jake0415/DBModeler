역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-F175 리뷰 — packages/domain 비밀번호 규칙 함수 passwordProblems(목업 pwProblems와 같은 규칙 · 문구 · 순서 + 사유 코드)
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-F175.md · 목업 docs/ux/mockups/assets/app.js(window.pwProblems 줄 · AUTH0.pwMin) · docs/impl/followups.md F-175
검토 대상: worktree t-p1-f175(브랜치 Jake0415/t-p1-f175) · 범위 2efa8bf..11961be(6adbff1 구현 · 11961be G1)
명령: `git diff 2efa8bf..11961be`
추적 ID: 없음

조정자 답(지적하지 않음): 이름 포함 금지는 목업에 없어 뺌(지시서대로) · 인자 순서(pw 첫 인자, id · min은 opts)는 받아들임 · 서버 적용은 T-P1-F138 몫.

중점:
1. 규칙 7개의 식 · 문구 · 순서가 목업과 글자 그대로 같은가(특수문자 범위 · \s가 잡는 공백 종류 · 대소문자 무시 ID 포함 · 3연속 · UTF-16 길이).
2. 목업 대조 시험(new Function으로 목업 함수 떼어 실행)이 시험 환경에서 안전한가(저장소 안 파일만 읽음 · 실행 코드는 목업 한 줄뿐) · 목업 줄 모양이 바뀌면 거짓 통과 대신 실패하는가.
3. 내보내기 · 타입이 FE · BE가 쓰기에 맞는가(PASSWORD_RULES as const · 빈 배열 = 통과) · 범위 밖 파일 없음 · G1 요약에 비밀 값 · 홈 경로 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run packages/domain/test/password.test.ts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TPF175-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
