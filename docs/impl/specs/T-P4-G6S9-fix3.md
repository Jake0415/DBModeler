# T-P4-G6S9 수정 3 — 재리뷰 2 높음 R201(수정 2가 만든 시험 약화)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: QA(시험 파일 — 제품 작업의 수정 회차)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-112, 브랜치 Jake0415/t-p4-g6s9(8b117c31 위). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 Codex gpt-6.2-astra · high · 수정 3(D-153 — 수정 3 ~ 5 구현은 Astra).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지. Codex 업데이트 안내는 받지 않는다.
- Orca 명령(worker_done)이 EPERM이면 무시하고, 마지막에 이 대화에 보고를 텍스트로 남긴다(조정자가 읽는다).

## 고칠 것(이 한 건만 — 시험 먼저 → RED → 고침)
- R201: e2e/behaviors/p4-g6s6-notify-cand.spec.ts:113 — 업무 키 조회(notify.mails SELECT만)는 그대로 두고, Mailpit에서 확인한 그 사건 메일들의 전체 수신 주소 집합(To · Cc · Bcc 전부)을 시드 계정의 기대 주소 집합과 정확히 같음으로 비교한다(포함 여부만 보지 않음 — MD-27 · D-094 §6). RED: 기대 주소 집합에서 하나를 빼거나 더해 실패 확인.
- 다른 시험 · 제품 코드는 바꾸지 않는다.

## 범위(쓰기 허용)
e2e/behaviors/p4-g6s6-notify-cand.spec.ts.

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · git push · E2E 직접 DB insert/update(SELECT만).

## 검사(G1)
- npm run typecheck · npm run lint · E2E p4-g6s6-notify-cand --workers=1. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + gpt-6.2-astra high · 수정 3. 끝에 worker_done(안 되면 텍스트 보고).

## 재리뷰 2 원문
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  03 고침 · 같은 결재 사건의 발송 행을 업무 키로 모아 제목이 다른 메일도 수신자 검사에 포함합니다.
  ① 결과·회수 메일은 모두 appr.line과 같은 outbox 키를 사용합니다. 참조·MD-43은 앱 알림만 생성하며, 별도 메일 접두는 없습
  니다.
  ② notify.mails는 SELECT만 합니다. DB 폴링 120초, Mailpit 행당 30초, 시험 전체 180초이며 개별 DB 연결·쿼리에는 별도 제한
  이 없습니다.
  ③ DB의 to_user 집합은 기대값과 정확히 비교합니다. Mailpit에서는 각 행의 주소가 수신자에 포함되는지만 확인합니다.
  [TP4G6S9-R201] 높음 · e2e/behaviors/p4-g6s6-notify-cand.spec.ts:113 · SMTP가 정상 수신자와 함께 결재선 밖 주소를 같은
  메일에 추가하면 기존 시험은 실패했지만 수정 2는 통과합니다(MD-27, D-094 §6). 업무 키 조회를 유지하고 Mailpit에서 확인한
  전체 수신 주소 집합도 시드 계정의 기대 주소 집합과 정확히 비교하세요.
  8b117c31 정적 재리뷰 및 git show --check 완료. E2E는 재실행하지 않았습니다.

