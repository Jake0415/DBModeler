역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 원래 지시서 docs/impl/specs/T-P1-08.md(조정자 판정 포함), 리뷰 지시서 docs/impl/specs/T-P1-08-review.md
작업: T-P1-08 수정 1 — 임시 비밀번호 로그인 뒤 이전 계정 캐시 · 돌아갈 주소 최종 경로 검사 · 화면을 떠난 뒤 늦은 응답(리뷰 TP108-01 ~ 03)
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (L2 수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 원래 지시서 할 일 3 · 4 · 5 · 7 · 9 · docs/arch/01-backend-architecture-v1.md §13.6(R-05) · followups F-148 · F-159
범위(쓰기 허용 경로): 원래 지시서와 같음(apps/web/** · docs/impl/test-runs/). 목업 수정 금지.
의존 · 이어받기: 같은 worktree t-p1-08 · 브랜치 Jake0415/t-p1-08 · 직전 검토 SHA 3461762.
권한 영향: 있음(R-05 임시 비밀번호 사용자 차단 · 이전 계정 정보 노출 방지)
추적 ID: SC-56 · SC-57 · R-05 · BH-login-007

고칠 것(막는 지적 — 치명 1 · 높음 2):
1. **TP108-01 치명** (LoginPage.tsx:114 · SessionGate.tsx:42 · 74) — 임시 비밀번호 로그인 성공(변경 단계로 가는 갈래)에서도 셸이 그려지기 **전에** 인증 · me 캐시를 비운다(지금은 일반 성공 · 변경 성공에서만 qc.clear). 이전 계정 캐시가 남은 상태에서 임시 비밀번호 계정으로 로그인 → 보호 주소 열기 · 뒤로 가기 → 이전 계정 셸 · 이름이 한 번도 그려지지 않음을 시험으로 확인(렌더 중간 상태 포함). SessionGate가 캐시된 me만으로 셸을 그리는 경로가 있으면 함께 막는다.
2. **TP108-02 높음** (returnTo.ts:31 · ErrorPage.tsx:97) — 검사를 '파싱한 URL'이 아니라 **실제로 이동 · 링크에 쓰는 최종 문자열**에 적용한다(정규화 뒤 결과가 `/`로 시작하고 `//` · `/\` 로 시작하지 않으며, 그 문자열을 다시 new URL(x, origin)으로 풀었을 때 같은 출처인지). 로그인 · 오류 화면 자기 자신 판별은 라우터가 실제로 맞추는 방식(대소문자 · 퍼센트 인코딩 · 끝 `/` · 중복 `/`)과 같게. [다시 시도] 링크 · navigate · 로그인 뒤 이동 모두 같은 함수 결과만 쓴다. 시험: `/%2F%2Fevil.example` · `/\evil` · `/%5Cevil` · `/LOGIN` · `/error/` · `//login` · `/./login` 등.
3. **TP108-03 높음** (LoginPage.tsx:115 · 69) — 화면을 떠난(unmount) 뒤 도착한 로그인 · 변경 응답이 비밀번호를 ref에 다시 쓰거나 이동 · 상태 변경을 일으키지 않게(AbortController 또는 살아 있음 표시). 시험: 응답 대기 중 unmount → 응답 도착 → ref null · navigate 호출 없음.

고치지 않는 것(중간 — 후속 F-182): TP108-04(클라이언트 검증 실패 · ID 빈 제출 때 비밀번호 칸 비우기). 손대도 되지만 회차 판정에는 넣지 않는다.

이어서 볼 것: 이 수정 뒤 조정자가 UX 화면 비교(docs/impl/specs/T-P1-08-ux.md)를 새 SHA로 돌린다.
시험(RED 먼저): 1 ~ 3 각각 실패 시험을 먼저 넣고 RED 확인 → GREEN. 시험 제목에 [R-05] · [BH-login-007] 등 추적 ID.
완료 기준: 원래 지시서와 같음 — npx vitest run apps/web/test · npm run lint · build · ci 통과(건너뜀 0) · 바뀐 파일 줄 커버리지 80% · G1 요약(--round 수정1 --model "claude-opus-5-5 · xhigh") 커밋.
금지: 원래 지시서와 같음 + main 병합/push · packages/* 수정 · 목업 수정.
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 처리(파일:줄 · 시험 이름) + 새 SHA.
Placement: this machine (local), the user named it.
