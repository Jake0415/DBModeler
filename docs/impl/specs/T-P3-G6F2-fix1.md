역할: fe
먼저 읽기: docs/impl/roles/_common.md, 지시서 docs/impl/specs/T-P3-G6F2.md, 리뷰 docs/impl/reviews/T-P3-G6F2-review.md
작업: T-P3-G6F2 수정 1 — 리뷰 1 높음 6
난이도: L3   모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: t-p3-109(브랜치 Jake0415/t-p3-109, 4a418ad1). main은 합치지 않아도 된다.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).

## 고칠 것(조정자 판정)
- **TG6F2-01 · 02(BH-error-021 · 022)** — 실제 화면 경로가 없다(서버 존재 숨김으로 범위 밖 시스템 코드를 모름 · 역할/시스템 변경 요청 계약 없음). **조정자 결정: 이번엔 만들지 않는다 → P4로 미룸(F-1260).** ErrorPage ?scope 분기와 그 단위 시험은 남겨도 되지만, **E2E 제목에서 [BH-error-021] · [BH-error-022] 행 태그를 뺀다**(실제 경로를 덮지 않는 시험이 행을 통과로 만들면 안 된다). 시험 이름은 무엇을 확인하는지 그대로 적는다.
- **TG6F2-03(BH-std-common-028)** — 목업이 사양: 현재 판이 이미 반영된 상태의 [원본 파일 고르기] 흐림을 목업 std-common 화면 · app.js와 동작 목록 BH-std-common-028 그대로 따른다(흐림 + 이유 툴팁). 단위 시험 ‘다른 파일은 고를 수 있다’가 목업과 다르면 목업에 맞게 고친다. E2E에서 흐림까지 단언.
- **TG6F2-04(MO-53)** — 제품 정보 창: 버전 · 빌드 · 배포 환경 값이 비어 있지 않음 + 릴리스 노트 · 라이선스 본문이 비어 있지 않음(행 · UX 계획 §3.1 기준)을 단언.
- **TG6F2-05(PN-52)** — 알림 센터 행이 말하는 경로 중 빠진 것(속성 이동 · 사라진 대상 안내 · 엑셀 검증 재진입)을 확인하는 시험에 태그를 달거나, 없으면 E2E를 쓴다. 정말 만들 수 없는 경로는 보고.
- **TG6F2-06** — 맡은 행 BH-std-common-004 ~ 008 · BH-uploads-029에 E2E(목록 · 검색 · 필터 · 집계 · 보류 행 상세 없음)를 쓴다. 기능이 없으면 목업대로 만들고, 못 만들면 이유.
- 중간 07 · 08 → followups(고치지 않음).

## 검사
typecheck · lint · 바꾼 web 시험 vitest · 바꾸거나 만든 E2E 파일만 `--workers=1`(메모리 여유 5GB 아래면 기다렸다). trace:test · test:record 금지.
보고 → `worker_done`: 지적별 결과, RED → GREEN, 수, 커밋 해시.
