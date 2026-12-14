# T-P4-G6S7 수정 2 — 재리뷰 1 높음 R01 · R02(수정 1이 만든 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-104, 브랜치 Jake0415/t-p4-g6s7(a11141f3 위). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. **sed -i 금지(지난번 썼음 — 이번엔 Edit만).**

## 고칠 것(아래 원문 — 시험 먼저 → RED → 고침, 이 두 건만)
- R01: 계정 확인(저장 직전 재확인)이 진행 중일 때 사유 입력도 잠근다(또는 확인 뒤 쓰기 직전 사유가 바뀌었으면 저장 취소). 화면 사유와 감사 로그 사유가 어긋나지 않음을 시험으로.
- R02: 확인 중 탭 이동 · 뒤로가기 · 언마운트면 그 확인을 취소하고, 쓰기 직전에 요청이 아직 유효한지(같은 마운트 · 같은 초안 세대) 검사해 아니면 쓰지 않는다. 돌아와 만든 새 초안이 이전 저장 성공으로 지워지지 않음을 시험으로.
- 다른 지적 없음. 이 두 건 밖은 바꾸지 않는다.

## 범위(쓰기 허용)
apps/web/src/pages/settings/org/* · apps/web/test(설정 관련), e2e/behaviors/p4-g6s4-settings-org.spec.ts.

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update. 홈(G6S8) · 알림(G6S9) 파일.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2) · E2E p4-g6s4-settings-org --workers=1. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.

## 재리뷰 1 원문
• 치명 0 · 높음 2 · 중간 0 · 낮음 0
  • 01 고침 · 사유 창에서 저장 직전 계정을 다시 확인하고, 계정이 바뀌면 안내와 입력을 유지한다.
  • 02 일부 · 정책·기관 정보 편집과 되돌리기는 잠기지만, 사유 입력과 탭 이동 뒤 이어지는 저장에 회귀가 있다.
  • 03 고침 · act와 target이 정확히 일치하는 최신 기록을 찾고, 10페이지 상한에 닿으면 ‘확인할 수 없음’을 표시한다.
  • 04 고침 · BH-settings-024·039를 운영 목표 fixme에 남겼다.
  • 05 고침 · 운영 목표를 함께 바꾸면 결재 정책 알림 본문에 포함한다.
  • 06 고침 · 중지 시스템도 관리 목록에서 이름을 찾아 표시한다.
  • 07 고침 · 초기화 API가 발급한 임시 비밀번호로 24시간 직전·경계·이후를 검사한다.
  • ① 감사 조회는 모든 페이지 요청에 취소 신호를 전달한다. 탭 이탈로 언마운트된 뒤 늦은 조회가 화면을 덮는 경로는 확인되
    지 않았다.
  • ② 사용자 확인 실패 후 잠금이 풀리고, 저장 실패 후 기존 복구 경로를 탄다. 확인 대기 중 취소는 잠긴다.
  • ③ 추적기는 두 태그를 fixme에서 수집해 건너뜀으로 집계한다. F-1508 P5.
  • ④ 알림 문구와 운영 목표 → 자기 승인 → 결재선 순서가 docs/ux/mockups/settings.html:494와 일치한다.
  • [TP4G6S7-R01] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:176 · 계정 확인 중에도 사유를 수정할 수 있어 화면에
    새 사유가 보여도 감사 로그에 이전 사유가 저장된다. 확인 중 사유 입력도 잠근다. 근거 docs/ux/mockups/
    settings.html:495.
  • [TP4G6S7-R02] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:851 · 계정 확인 중 브라우저 뒤로가기로 다른 설정 탭에
    이동해도 이전 확인 응답이 쓰기를 시작한다. 기관 탭으로 돌아와 수정한 새 초안도 이전 저장 성공으로 지워질 수 있다. 언
    마운트 시 확인을 취소하고 쓰기 직전에 요청이 유효한지 검사한다. 근거 docs/impl/trace/behaviors/settings.json:51.
  a11141f3 정적 재리뷰에서 변경 파일의 UTF-8·줄 끝과 git diff --check를 확인했다. 테스트는 재실행하지 않았다.

