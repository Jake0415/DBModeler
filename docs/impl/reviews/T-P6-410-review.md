# T-P6-410 리뷰 기록

## 처음 구현(opus-5-5 medium — 커밋 10개, 끝 9c57d39a)
- ① domain AREA_LIFE_DENY system_off · system_deleted(409, 목업 areaSysOffWhy 문구) + rules AreaLifeGateInput.system(선택) — 권한 판정 뒤 restore · revive만. ② 계약 이유 코드 · 409 예시(api:export · generate · verify). ③ API restore · revive가 시스템 → 영역 순서로 잠그고 같은 시스템 확인 뒤 gateInput.system. 408 기록 시험을 D-196대로 409 기대(+ 권한 없는 사용자 403 먼저 · 시스템 다시 사용 뒤 200). ④ 보관함 응답 system {name, state} 더하기 · 화면 흐리게 + 이유(목업 sysDim) · 409면 서버 문구 + 다시 읽기. ⑤ E2E system-p3cov 1건(열어 둔 사이 시스템 사용 중지).
- G1: typecheck(web은 스크래치 tsconfig paths로) · lint 통과, vitest 2960/0/0, api:verify, 통합 p6-202-area-life 59/59, E2E system-p3cov 40/0/1(기존 fixme F-1838), 커버리지 rules 94% · domain 100% · web areaLife 100% · AreaLifeDialogs 81%.
- 환경: worktree 빈 node_modules에 그 worktree packages를 가리키는 @neodb 접합을 만듦 · E2E 웹 서버를 스크래치 vite 별칭으로(main dist가 새 이유 코드를 모름 — main 병합 · build 뒤에는 기본 설정으로 맞음) → F-1902와 같은 꼴, 병합 확인 E2E에서 기본 설정으로 다시 확인.
- 자진 보고: /dev/null에 sed -i 한 번(실패 · 변경 없음), E2E 로그를 무시되지 않는 폴더에 썼다가 옮김(커밋 안 됨) → 수용. system_deleted는 API로 만들 수 없어 단위 · 화면 시험만.

## 리뷰 1(Sol medium — main...9c57d39a) — 치명 0 · 높음 2
- [TP6410-01] 높음 · SystemPage.tsx:949 — 사용 중지 시스템 홈을 새로 열면 GoneSystemHome이 배너만 → 보관함 없음(추가 E2E는 시스템 중지 전 보관함을 열어 두어 이 경로를 안 봄).
- [TP6410-02] 높음 · AreaLifeDialogs.tsx:795 — 흐린 버튼 run이 guard() 전에 시스템 상태 토스트 → 권한 우선 위반.
- API 권한 우선 · 시스템 → 영역 잠금 · 잠근 뒤 소속 재확인 · 보관함 system 필드 · 408 기록 시험 409 전환(단언 강화)은 확인됨.
- 판정: 두 건 막는 실패 → 수정 1(opus-5-5 medium).

## 수정 1(opus-5-5 medium — 74602be3 RED · d380485a GREEN)
- TP6410-01: GoneSystemHome(사용 중지)에 배너 + GoneArchive(Archive + PurgeDialog), 삭제된 시스템 홈 그대로. E2E '시스템을 먼저 사용 중지한 뒤 들어가기' 추가(API 준비).
- TP6410-02: checkUser가 같은 계정이면 최신 Me, 보관함 run은 guard(세션 · 계정 · 최신 역할 area.manage) 뒤 시스템 이유.
- 보고: RED web 단위 3건 실패 → GREEN, web 10파일 260 통과, E2E system-p3cov 41/0/1(메모리 11.8 · 11.6GB), lint 통과, 커버리지 AreaLifeDialogs 85.3% · SystemPage 91.7% · userCheck 85.7%. typecheck는 worktree node_modules가 main dist를 봐 web 4건 실패 — 스크래치 tsconfig(worktree dist)로 0 오류 → 병합 뒤 G4에서 확인.
- 범위 밖 보고: 목업 SYS_OFF [+ 업무 영역] 흐리게가 GoneSystemHome에 없음 → F-1906.

## 재리뷰 1(Sol medium — 9c57d39a..d380485a) — 치명 0 · 높음 1
- TP6410-01 · 02 해결.
- [TP6410-RR1-01] 높음(이번 수정이 만든 회귀) · SystemPage.tsx:870 — GoneArchive가 시스템이 바뀌어도 유지돼 이전 시스템의 영구 삭제 확인창이 남음 → 확인하면 이전 시스템 영역 id로 삭제(단위 시험으로 재현됨).
- 판정: 회귀 높음 → 막는 실패, 수정 2(opus-5-5 medium — key={system.code}).

## 수정 2(opus-5-5 medium — 91868372 RED · 05196a7f GREEN)
- GoneArchive에 key={system.code}(리뷰 제안 그대로, SystemPage.tsx +2 −1). 켜진 시스템 홈은 SystemHome key가 이미 있어 같은 문제 없음(시험 처음부터 통과). vitest system* 4파일 153/0/0(순차), SystemPage 줄 91.66%, lint 0. typecheck는 앞 회차와 같은 우회로 0건.
- 판정: **조정자 통과**(재리뷰 2 생략 — 리뷰어가 제시한 고칠 방향 한 줄 그대로 + RED → GREEN 시험, 속도 규칙 1). → 병합 · G4 · 병합 확인 E2E M05(408 + 410).
- G4(main 85f5f175) 통과 — 797 파일 · 13394 · push. 병합 확인 E2E M05(408 + 410) 시작.
- **병합 확인 E2E M05**(main 52c4db51, t-p3-107 · opus medium, 기본 설정 workers=1): p6-bypass 11/0/0 · p6-matrix 16/0/0 · system-p3cov 41/0/1(410 보관함 2건 통과, 건너뜀 = 기존 fixme F-1838) · model-p3cov 52/0/3(기존 fixme D-070 · F-1837) — **통과**, 재실행 없음. F-1902 접합 4개를 시험 동안만 떼고 같은 대상으로 복구(작업자 보고).
