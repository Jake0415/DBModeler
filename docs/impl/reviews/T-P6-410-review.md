# T-P6-410 리뷰 기록

## 처음 구현(opus-5-5 medium — 커밋 10개, 끝 9c57d39a)
- ① domain AREA_LIFE_DENY system_off · system_deleted(409, 목업 areaSysOffWhy 문구) + rules AreaLifeGateInput.system(선택) — 권한 판정 뒤 restore · revive만. ② 계약 이유 코드 · 409 예시(api:export · generate · verify). ③ API restore · revive가 시스템 → 영역 순서로 잠그고 같은 시스템 확인 뒤 gateInput.system. 408 기록 시험을 D-196대로 409 기대(+ 권한 없는 사용자 403 먼저 · 시스템 다시 사용 뒤 200). ④ 보관함 응답 system {name, state} 더하기 · 화면 흐리게 + 이유(목업 sysDim) · 409면 서버 문구 + 다시 읽기. ⑤ E2E system-p3cov 1건(열어 둔 사이 시스템 사용 중지).
- G1: typecheck(web은 스크래치 tsconfig paths로) · lint 통과, vitest 2960/0/0, api:verify, 통합 p6-202-area-life 59/59, E2E system-p3cov 40/0/1(기존 fixme F-1838), 커버리지 rules 94% · domain 100% · web areaLife 100% · AreaLifeDialogs 81%.
- 환경: worktree 빈 node_modules에 그 worktree packages를 가리키는 @neodb 접합을 만듦 · E2E 웹 서버를 스크래치 vite 별칭으로(main dist가 새 이유 코드를 모름 — main 병합 · build 뒤에는 기본 설정으로 맞음) → F-1902와 같은 꼴, 병합 확인 E2E에서 기본 설정으로 다시 확인.
- 자진 보고: /dev/null에 sed -i 한 번(실패 · 변경 없음), E2E 로그를 무시되지 않는 폴더에 썼다가 옮김(커밋 안 됨) → 수용. system_deleted는 API로 만들 수 없어 단위 · 화면 시험만.
