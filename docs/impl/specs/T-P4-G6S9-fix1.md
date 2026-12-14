# T-P4-G6S9 수정 1 — 리뷰 1 치명 01 · 높음 02 ~ 04

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: BE + QA(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-112, 브랜치 Jake0415/t-p4-g6s9(1be6d5c1 위). 먼저 git merge main(G6S1 · G6S6 병합분 — 충돌은 두 쪽 다 살림). worktree-env는 이미 했으면 다시 하지 않는다(이 worktree DB 이름은 지난번처럼 -Name).
- 모델 claude-opus-5-5 · medium · 수정 1.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. **sed -i 금지(지난번 한 번 썼음 — 이번엔 Edit만).**

## 고칠 것(아래 원문 — 시험 먼저 → RED → 고침)
- 01 (치명, MD-43 알림 정보 노출): 영역 편집 권한만 있고 그 결재 문서를 열람할 수 없는 사람에게 문서 번호 · 반영 상태를 보이지 않는다(설계 §13.2). 받는 사람마다 문서 열람권을 판정해(기존 열람 판정 함수 재사용 — 새로 만들지 않음) 열람권이 없으면 문서 번호 · 상태 없는 문구로 보내거나 보내지 않는다(목업 · packages/domain candReviewText가 허용하는 쪽 — 계약 변경이 필요하면 orca orchestration ask). 열람권 없는 수신자 통합 시험(RED → GREEN).
- 02 (높음): 사용 중지(a.off) 영역은 MD-43 알림 대상에서 뺀다. 통합 시험 추가.
- 03 (높음, E2E notify-cand:87): 첫 메일 도착 즉시 한 번 조회하지 말고, 해당 발송 작업(작업기 job)이 모두 끝난 뒤 전체 수신자 집합을 정확히 비교한다(결재선 밖 메일이 없음을 단언, MD-27 · D-094 §6).
- 04 (높음, p4-204-mypage:493 BH-_shell-077): shell-p3의 077 시험을 지우고 이 시험에 기대므로, 기본 밀도 저장 뒤 다른 화면으로 이동해 실제 행 높이(--row 또는 계산된 높이)가 36px인지 단언한다(data-density만 보지 않음). 이 파일의 그 시험만 고친다.
- 05 (커버리지)는 조정자 판정: 큰 기존 파일은 바꾼 줄 커버리지로 본다 — 보고에 dict.service.ts · dict.sql.ts의 바꾼 줄 커버 여부만 적는다(추가 시험 불필요). 06 · 07(중간)은 followups — 고치지 않는다.

## 범위(쓰기 허용)
apps/worker/src · apps/worker/test(알림), apps/api/src · apps/api/test(열람 판정 재사용이 api 쪽이면), e2e/behaviors/p4-g6s6-notify-cand.spec.ts · e2e/behaviors/p4-204-mypage.spec.ts(077 시험만).

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update. 설정(G6S7) · 홈(G6S8) 파일.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2) · notify 통합 시험 · 두 E2E 파일 하나씩 --workers=1(p4-204는 -g 077). RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.

## 리뷰 1 원문
• 치명 1 · 높음 4 · 중간 2 · 낮음 0
  [TP4G6S9-01] 치명 · apps/worker/src/notify/handlers.ts:34 · 영역 편집 권한만 있는 모델러에게 열람 불가 결재 문서의 번호
  와 반영 상태가 노출됩니다. 설계 §13.2에 따라 문서 열람권이 있는 수신자에게만 문서 번호와 상태를 표시하세요.
  [TP4G6S9-02] 높음 · apps/worker/src/notify/context.ts:78 · 사용 중지 영역에도 MD-43 알림이 발송되어 읽기 전용 화면으로
  안내합니다. a.off가 참인 영역을 제외하고 통합 시험에 추가하세요.
  [TP4G6S9-03] 높음 · e2e/behaviors/p4-g6s6-notify-cand.spec.ts:87 · 예상 수신자에게 메일이 도착하자마자 한 번만 조회해
  이후 발송된 결재선 밖 메일을 놓칩니다. 해당 발송 작업이 모두 끝난 뒤 전체 수신자를 비교하세요(MD-27, D-094 §6).
  [TP4G6S9-04] 높음 · e2e/behaviors/p4-204-mypage.spec.ts:493 · BH-_shell-077 태그는 남아 있지만 기본 밀도는 data-density
  만 확인해 저장 후 실제 높이가 36px이 아니어도 통과합니다. 다른 화면으로 이동한 뒤 --row가 36px인지 확인하세요.
  [TP4G6S9-05] 높음 · docs/impl/03-test-plan.md:111 · 작업자 보고의 dict.service.ts·dict.sql.ts 파일 커버리지는 58%·53%로
  G1 기준 80%에 미달합니다. 누락된 분기를 검증해 파일별 결과를 제출하세요.
  [TP4G6S9-06] 중간 · apps/api/src/dict/dict.sql.ts:146 · 탭이 붙은 -는 목록과 집계에서 표기 없음으로 처리되지만 org=- 필
  터에서 빠집니다. SQL의 공백 정규화를 normalizeOrg와 맞추세요.
  [TP4G6S9-07] 중간 · apps/worker/src/notify/context.ts:73 · 같은 이름의 단어·용어 후보가 같은 영역에서 함께 반영되면 한
  건으로 집계됩니다. 후보 ID를 기준으로 중복 위치를 제거하고 건수를 계산하세요.
  1be6d5c1만 정적 리뷰했습니다. dict.service.ts:405의 내용과 UTF-8·LF를 확인했고 git diff --check를 통과했습니다. 변경된
  E2E에 직접 DB 쓰기는 없으며, 시험은 재실행하지 않았습니다.

