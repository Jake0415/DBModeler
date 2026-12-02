역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-07 리뷰 — apps/web 셸(Vite 8 · React 19 · 토큰 · 상단 바 · 모델 트리 틀 · 세션 확인 · canUser 권한별 메뉴)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-07.md · docs/impl/roles/fe.md · 목업 docs/ux/mockups/assets/app.js(buildShell 3505 ~ 3544줄 · DICT_TABS 2831줄 · drawTree 3155줄 근처) · docs/ux/01-design-guide.md · docs/ux/15-rbac.md · 29-rbac-r2.md(R-17 숨김 · 흐리게) · docs/arch/05-api-contract.md §2
검토 대상: worktree t-p1-07(브랜치 Jake0415/t-p1-07) · 범위 718cf5f..63dccf6(55c124d 구현 · 63dccf6 G1 기록)
명령: `git diff 718cf5f..63dccf6 --stat` · `git diff 718cf5f..63dccf6 -- apps/web package.json docs/impl/test-runs` · lock은 `git diff 718cf5f..63dccf6 --stat -- package-lock.json`과 추가 패키지 이름 · 판만
추적 ID: 없음

구현자 요약: 목업 제품 셸대로 메뉴는 상단 바(buildShell), 왼쪽은 모델 트리(지시서의 ‘왼쪽 내비게이션 묶음’ 문구와 다름 — 조정자는 목업 = 사양으로 받음). 판정 accessFor = canUser 두 번(지금의 나 / 기한 · 임시 비밀번호를 뺀 나)으로 숨김 · 흐리게 + 이유. 401 → /login?from=… · 403 · 500 → /error. Vite 프록시 changeOrigin false로 Origin 가드 통과. 추가 패키지: react · react-dom 19.3.1 · vite 8.4.0 · @vitejs/plugin-react 6.3.1 · @tanstack/react-query 5.108.4 · react-router 7.18.7 · @testing-library/react 16.3.3 · @testing-library/dom 10.4.2 · jsdom 31.0.1 · @types/react 19.3.3 · @types/react-dom 19.3.0. 단위 635 · 웹 커버리지 줄 98.85%.

중점:
1. **권한 판정**: 숨김 · 흐리게가 `canUser` 하나로만 정해지는가(역할 이름 비교 · 새 권한 id · 손으로 쓴 표 없음). 메뉴 · 권한 id 표가 목업 buildShell 조건과 같은가(관리▾ = settings 또는 users · 감사 로그 단독 = audit.view이고 관리▾가 보이면 숨김 · 바구니 = dict.request). ‘canUser 두 번’ 방식이 흐리게 이유를 거짓으로 만드는 경우(역할상 할 수 없는 일을 흐리게로 보여 존재를 드러냄 · 반대로 숨김) — R-17.
2. **세션 · 보안**: 401/403/500 분기, 리다이렉트 `from` 값이 바깥 주소(open redirect — `//evil` · `https:` · 역슬래시)로 갈 수 없는가. 프록시 설정이 Origin · Host 가드를 약화하지 않는가(changeOrigin · 헤더 덮어쓰기). 사용자 이름 · 역할을 화면에 넣을 때 dangerouslySetInnerHTML 등 이스케이프 우회 없음. 비밀 값 · 홈 경로가 커밋 · G1 요약에 없음.
3. API는 `@neodb/api-client`로만 — fetch 직접 호출 · 계약 밖 엔드포인트 없음. TanStack Query 키 · 재시도가 401에서 무한 재시도하지 않는가.
4. 접근성: 흐리게 = aria-disabled + aria-describedby 이유(디자인 가이드 §6.8), 메뉴 키보드(Esc · 바깥 클릭 · 포커스 이동), 트리 접기 단축키가 입력 칸에서 막히는가.
5. 토큰 값이 목업 CSS와 같은 값인가(복사 근거) · 1920 기준 배치. 글꼴 @import 제거는 지시서 범위 안(T-P1-15 몫)인지.
6. 빌드 · 설정: 루트 tsconfig · lint · vitest 설정과 맞는가(ESM), 루트 package.json 변경이 스크립트 줄만인가, lock 변경이 새 의존성 외에 기존 줄 의미를 바꾸지 않는가(구현자: peer 표시 정리 37줄). 시험이 허용 · 거부를 실제로 단언하는가(가짜 fetch가 너무 관대해 거짓 통과하지 않는가).
7. 범위 밖 파일 변경 없음(packages/* · apps/api · 목업).
- 구현자가 남긴 것(다시 올리지 않아도 됨): 기관 이름 · 건수 배지 · 트리 내용 · 본문 내용 없음(뒤 작업), SESSION_EXPIRED 코드는 BE 소문자 코드 정리(F-138) 뒤 동작, 임시 비밀번호 → 변경 화면 흐름은 T-P1-08.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/web`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP107-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
