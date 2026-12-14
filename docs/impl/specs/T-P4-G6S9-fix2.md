# T-P4-G6S9 수정 2 — 재리뷰 1 높음 03(일부 고침) 마무리

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: QA(시험 파일 — 제품 작업의 수정 회차)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-112, 브랜치 Jake0415/t-p4-g6s9(9427f4ca 위). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지.

## 고칠 것(이 한 건만 — 시험 먼저 → RED → 고침)
- 03 남은 부분: e2e/behaviors/p4-g6s6-notify-cand.spec.ts:92 — 메일 제목으로 걸러 기다리므로 같은 결재 사건에서 다른 제목으로 결재선 밖 사람에게 나간 메일을 놓친다. 제목 대신 결재 사건의 업무 키(문서 id 등 notify.mails에 있는 연결 값 — SELECT만)로 그 사건의 발송 행 전체를 모아, 전부 sent/failed로 확정된 뒤 전체 수신자 집합이 기대와 정확히 같음을 단언한다(MD-27 · D-094 §6). RED: 기대 집합에 일부러 사람을 빼거나 더해 실패 확인.
- 다른 시험 · 제품 코드는 바꾸지 않는다.

## 범위(쓰기 허용)
e2e/behaviors/p4-g6s6-notify-cand.spec.ts(필요하면 같은 폴더 시험 도우미 — 기존 동작 바꾸지 않음).

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update(SELECT만).

## 검사(G1)
- npm run typecheck · npm run lint · E2E p4-g6s6-notify-cand --workers=1. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.

## 재리뷰 1 원문
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • 01 고침 · 문서 열람권이 없는 수신자에게 문서 번호와 결재 상태를 뺀 재검토 알림을 보냅니다.
  • 02 고침 · 사용 중지 영역을 제외하며, 같은 문서의 활성 영역에는 알림이 갑니다.
  • 03 일부 · 일치하는 제목의 메일은 발송 완료까지 기다리지만, 같은 발송 작업에서 다른 제목으로 나간 메일은 놓칩니다.
  • 04 고침 · 기본 밀도 저장 후 /approvals에서 표 행 높이에 쓰이는 --row가 36px인지 단언합니다.
  • ① 수신자마다 canUserSeeDoc을 적용합니다. 열람권이 없으면 앱 알림 제목·본문·링크에 문서 ID·번호·결재 상태가 없고, MD-
    43은 메일을 발송하지 않습니다.
  • ② a.off는 영역별로 적용되고, 같은 후보가 나온 활성 영역에는 알림이 남는 통합 시험이 있습니다.
  • ③ notify.mails는 SELECT만 합니다. 폴링과 시험에 시간 상한이 있고, 개별 DB 연결·쿼리에는 별도 상한이 없습니다.
  • ④ 계산된 CSS 변수 --row를 검사합니다. 렌더링된 행의 높이를 직접 재지는 않습니다.
  • [TP4G6S9-03] 높음 · e2e/behaviors/p4-g6s6-notify-cand.spec.ts:92 · 결재선 밖 수신자에게 다른 제목으로 발송하면 시험이
    통과할 수 있습니다. 제목 대신 결재 사건의 업무 키로 발송 행 전체를 확인하세요.
  9427f4ca 정적 재리뷰와 git show --check를 완료했습니다. 시험은 재실행하지 않았습니다.

