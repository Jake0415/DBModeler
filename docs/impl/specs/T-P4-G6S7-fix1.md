# T-P4-G6S7 수정 1 — 리뷰 1 높음 7건(01 ~ 07)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE + BE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-104, 브랜치 Jake0415/t-p4-g6s7(770a6da1 위). 먼저 git merge main(G6S2 · G6S3 · G6S4 · G6S5 병합분 — 충돌은 두 쪽 다 살림). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 1.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**. 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지.

## 고칠 것(아래 원문 — 시험 먼저 → RED → 고침)
- 01 · 02 (038): 사용자 확인을 쓰기 직전(사유 창 [확인] 뒤 실제 PATCH 바로 앞)에 다시 한다. 확인 응답을 기다리는 동안 편집 · 되돌리기를 잠그거나, 초안이 바뀌면 저장을 취소한다. 새로고침 안내 · 입력 유지를 E2E로.
- 03 (024): 행별 마지막 변경을 첫 100건 검색에 기대지 않는다. 서버 감사 목록 API가 행위 · 대상 필터를 이미 받으면 정확히 걸러 최신 한 건만 받고, 안 받으면 apps/api 감사 목록에 그 필터를 더한다(계약 packages/* 변경이 필요하면 orca orchestration ask). 다음 페이지에 있는 경우를 통합 · 단위 시험으로.
- 04: 운영 목표 화면은 없다(F-1508, P5). BH-settings-024 · 039 행은 운영 목표 부분이 빠진 채 통과로 집계되지 않게 — 그 행 태그를 단 통과 시험에서 태그를 떼고, 운영 목표 부분 fixme(사유: 화면 없음 — F-1508 P5)에 행 태그를 둔다(D-094 §6). 구현한 부분의 시험은 태그 없이 그대로 남긴다.
- 05 (039 알림 본문): 결재선 · 자기 승인 변경이 있을 때만 보내는 조건은 유지하고, 본문에는 즉시 적용된 변경 전부(운영 목표 포함)를 목업 settings.html 494 ~ 501처럼 담는다.
- 06 (120): 담당 배정이 유지된 중지 시스템도 이름으로 — 중지 시스템을 포함하는 관리 목록으로 이름을 해석한다.
- 07 (131): 초기화로 발급한 임시 비밀번호의 24시간 경계와 만료 뒤 거절을 통합 시험에서 확인(만료값 직접 주입 말고 초기화 API로 발급 → 시계 이동 또는 발급 시각 기준 계산).

## 범위(쓰기 허용)
지시서 T-P4-G6S7과 같다(apps/web · apps/api src/test, p4-g6s4-settings-org/users.spec.ts) + 필요하면 apps/api 감사 목록 필터.

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2) · 관련 test:integration 파일 · 두 E2E 파일 하나씩 --workers=1. 바꾼 파일 커버리지 80%. RED 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.

## 리뷰 1 원문
• 치명 0 · 높음 7 · 중간 0 · 낮음 0
  • [TP4G6S7-01] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:819 · BH-settings-038. 사유 창을 연 뒤 다른 탭에서 계
    정을 바꾸면 최종 저장은 사용자 확인을 건너뛴다. 쓰기 직전에 다시 확인하고 새로고침 안내와 입력 유지를 E2E로 검증한다.
  • [TP4G6S7-02] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:523 · 사용자 확인 응답을 기다리는 동안 되돌리거나 편집
    해도 클릭 당시 값으로 저장이 진행된다. 확인 중 편집과 되돌리기를 잠그거나 초안이 바뀌면 저장을 취소한다.
  • [TP4G6S7-03] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:283 · BH-settings-024. 시스템 결재선 감사 등이 검색 결
    과 첫 100건을 채우면 기관 결재선의 기록이 다음 페이지에 있어도 빈칸으로 표시된다. 서버에서 행위와 대상을 정확히 필터
    링한 뒤 최신 한 건을 조회한다.
  • [TP4G6S7-04] 높음 · e2e/behaviors/p4-g6s4-settings-org.spec.ts:216 · 운영 목표의 마지막 변경 표시와 감사 E2E가 빠진
    상태에서 BH-settings-024·039가 통과로 집계된다. 운영 목표까지 구현·검증하거나 해당 행의 통과 집계를 보류한다(D-094
    §6).
  • [TP4G6S7-05] 높음 · apps/api/src/approvals/approvals.service.ts:1260 · 운영 목표와 결재선을 함께 저장하면 알림 본문에
    서 운영 목표 변경이 빠진다. 결재선·자기 승인 변경을 발송 조건으로 유지하면서 목업 494~501줄처럼 즉시 적용된 변경을 본
    문에 모두 담는다.
  • [TP4G6S7-06] 높음 · apps/web/src/pages/settings/UserPanel.tsx:107 · BH-settings-120. 담당 배정이 유지된 중지 시스템은
    조회 목록에서 빠져 이름 대신 코드가 표시된다. 중지 시스템을 포함하는 관리 목록으로 이름을 해석한다.
  • [TP4G6S7-07] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:543 · G6S4-07의 실제 만료 검증이 남아 있다. 기존 통
    합 시험은 만료값을 직접 주입하므로 초기화가 잘못된 유효기간을 발급해도 통과한다. 초기화로 발급한 비밀번호의 24시간 경
    계와 만료 후 거절을 통합 시험에서 확인한다.
  지정 diff를 정적으로 리뷰했고 git diff --check를 통과했다. 테스트는 재실행하지 않았다.

