역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-09 리뷰 — 홈 틀(SC-55) · 마이페이지(SC-51) · 설정 › 사용자 · 역할(SC-42) · 설정 진입 가드(F-190) · F-178(일부) · F-182
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-09.md(할 일 · 조정자 판정 ① ~ ⑤ — 지시서 그대로 고른 것은 지적하지 않음) · 목업 docs/ux/mockups/home.html · mypage.html · settings.html · assets/app.js · 동작 목록 docs/impl/trace/behaviors/home.json · mypage.json · settings.json · docs/ux/14-user-account-auth.md · docs/ux/15-rbac.md · 29-rbac-r2.md · packages/rules PERMS · docs/ux/01-design-guide.md §6 · §8 · §11.2
검토 대상: worktree t-p1-09(브랜치 Jake0415/t-p1-09) · 범위 `origin/main...Jake0415/t-p1-09`(세 점 — main merge cb4880e 포함, 커밋 05aaa4d · 29e5f22 · 8521486 · 4636489 · 8bb87f8 · cb4880e · e785329)
명령: `git diff origin/main...Jake0415/t-p1-09 --stat` 뒤 필요한 파일만 `git diff origin/main...Jake0415/t-p1-09 -- <파일>`
추적 ID: SC-55 · SC-51 · SC-42 · BH-home · BH-mypage · BH-settings(지시서 목록) · F-190 · F-182

구현자 요약: 홈 배치 lead(admin > da > owner > modeler) · 값 없는 섹션은 '아직 연결되지 않았습니다' · 7일 안 만료 계정(iamListUsers) · 사전 구축 순서 닫기(localStorage). 마이페이지 프로필(Me 조회 전용) · 보안(비밀번호 변경 — 실패 시 세 칸 비움, 지금 비밀번호 대조는 서버). 설정 사용자 · 역할(목록 · 패널 · 등록 → 임시 비밀번호 창 · 초기화 · 중지 · 다시 사용 · 자기 계정 흐리게) · 진입 가드 RequirePerm(need Admin). iam 오류 code → 문구 표(session/iamError.ts) · 공용 Toast · Tabs · ConfirmDialog. ci 0 · G1 통과 1772 · 줄 커버리지 96.95%.

조정자 답(지적하지 않음): 지시서 '조정자 판정' ① ~ ⑤로 고른 범위(Me에 없는 값 · 계약 없는 섹션 · 탭 수 · 저장 바 없음) · 계약 후속 F-197 · F-198 · F-191(글꼴) · 홈 · 마이페이지 · 설정이 브라우저 제목을 바꾸지 않음 · 403 화면의 ?req=&what= 무시.

중점:
1. 권한: 화면 표시 판정이 canNow(@neodb/rules) 한 곳인가(역할 이름 하드코딩 없음 — 배치 lead만 예외). 설정 가드 · 계정 관리 숨김 · 자기 계정 흐리게 + 이유. 서버 403 처리(나 다시 읽기) 갈래.
2. 임시 비밀번호: 창 닫힘 · Esc · 화면 이탈 · 다른 계정 전환 때 값이 메모리 · DOM · 캐시 · 로그에 남지 않는가. 복사 실패 처리.
3. 비밀번호 변경: 입력값이 질의 캐시 · 오류 문구 · 콘솔에 남지 않는가, 성공 뒤 다른 세션 끊김 · 이 세션 유지 흐름, 오류 code 갈래(domain + 소문자).
4. 설정 사용자 목록 · 패널: 다른 사용자로 바꿀 때 이전 패널 값(편집 중 · 늦은 응답)이 섞이지 않는가. 동시 변경(409) · 마지막 Admin 규칙 · 중지 사유 필수.
5. 날짜(지역 날짜 localDay) · 7일 안 만료 계산 경계(D-0 · D-7 · 시간대).
6. 사람이 친 값은 글자로만(dangerouslySetInnerHTML 없음) · 새 결함 · 범위 밖 파일 없음 · 시험이 모의 객체로 거짓 통과하지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP109-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
