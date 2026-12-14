# T-P4-108 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 a0222ea4) — 높음 6
```
• 치명 0 · 높음 6 · 중간 0 · 낮음 0
  [TP4108-01] 높음 · e2e/scenarios/s11-two-person-confirm.spec.ts:378
  확인 POST 자체가 만료를 확정할 수 있어, 자동 취소 워커가 멈춰도 시험이 통과할 수 있습니다. D-123 ⑥에 따라 확인 POST
  전에 워커가 남긴 만료 감사와 신청자 알림을 검증하세요.
  [TP4108-02] 높음 · e2e/scenarios/s11-two-person-confirm.spec.ts:58
  localhost:55432/neodb_* 검사는 다른 worktree나 관문 DB 주소도 허용합니다. UPDATE는 요청 ID와 wait 상태로 한 행에
  한정되지만, 접속 대상은 시나리오가 잠근 DB와 대조하지 않습니다. T-P4-108의 DB 격리 조건에 맞춰 서버·포트·DB 이름이
  일치할 때만 연결하세요.
  [TP4108-03] 높음 · e2e/scenarios/s11-two-person-confirm.spec.ts:127
  사유 입력란이 사라지면 count() 분기가 입력을 건너뜁니다. 목업 docs/ux/mockups/settings.html:548과 D-094 §6에 맞춰 높
  은 역할 부여와 담당 확대에서는 필수 사유란을 단언하고, 일반 담당 변경에서는 사양에 맞는 분기를 명시하세요.
  [TP4108-04] 높음 · e2e/scenarios/s12-project-close.spec.ts:17
  DB 복원 훅이 collab 종료 훅보다 먼저 등록되어, 성공하거나 중간에 실패한 뒤에도 collab이 살아 있는 상태에서 DB 복원이
  시작됩니다. e2e/scenarios/collab-server.ts:68의 종료 순서에 맞춰 beforeRestore에서 소켓과 서버가 종료됐는지 확인한
  뒤 복원하세요.
  [TP4108-05] 높음 · e2e/scenarios/s12-project-close.spec.ts:158
  엑셀 묶음 인계를 응답 건수와 알림 문구로만 확인합니다. 소유자 갱신이 빠져도 통과할 수 있습니다. S-12의 인계 요건에
  맞춰 tmodin의 내 묶음 목록에 업로드한 batchId가 있는지 검증하세요. 근거는 docs/impl/01-task-list.md:63입니다.
  [TP4108-06] 높음 · e2e/scenarios/s12-project-close.spec.ts:139
  stop 응답을 종료 계획 API와 비교한 뒤 실제 중지 상태는 tmod만 확인합니다. 두 API가 texp를 함께 누락하거나 응답만 맞
  고 중지 저장이 빠져도 통과할 수 있습니다. S-12의 일괄 중지 요건에 맞춰 시드 기준 대상인 tmod와 texp를 명시하고 두 계
  정의 저장된 중지 상태를 확인하세요. 근거는 docs/impl/01-task-list.md:63, packages/domain/src/test-accounts.ts:40입니
  다.
  커밋 a0222ea4를 정적으로 검토했습니다. git diff --check는 통과했고 E2E는 실행하지 않았습니다.
```

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 9f32b47f) — 높음 3
```
• 치명 0 · 높음 3 · 중간 0 · 낮음 0
   이전 지적    판정    확인 결과
  ━━━━━━━━━━━  ━━━━━━  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   TP4108-01    일부    확인 POST 전에 만료 상태·감사·신청자 알림을 단언합니다. 운영 worker의 작업 등록은 검증하지 못
                        합니다.
  ───────────  ──────  ───────────────────────────────────────────────────────────────────────────────────────────────
   TP4108-02    일부    URL 본문의 서버·포트·DB 이름을 비교합니다. PostgreSQL 클라이언트가 적용하는 연결 옵션이 비교
                        에서 빠졌습니다.
  ───────────  ──────  ───────────────────────────────────────────────────────────────────────────────────────────────
   TP4108-03    고침    높은 역할 부여와 담당 확대에서 필수 사유와 빈 사유 제출 차단을 검사합니다. 일반 변경에서는 사
                        유란이 없음을 확인합니다.
  ───────────  ──────  ───────────────────────────────────────────────────────────────────────────────────────────────
   TP4108-04    일부    확보한 collab 핸들은 DB 복원 전에 정리합니다. 시작에 실패하고 종료 확인도 실패하면 복원 관문
                        이 프로세스를 놓칩니다.
  ───────────  ──────  ───────────────────────────────────────────────────────────────────────────────────────────────
   TP4108-05    고침    인수자 tmodin의 내 묶음 목록에서 같은 batchId와 소유자를 확인합니다.
  • [TP4108-R01] 높음 · e2e/scenarios/s11-two-person-confirm.spec.ts:76
    테스트가 expireAdminRequests를 직접 호출하므로 운영 레지스트리에서 org.admin_requests_expire가 빠져도 통과할 수 있
    습니다. D-123 ⑥에 따라 운영 레지스트리에서 해당 작업과 예약을 확인하고 등록된 핸들러를 실행하면, 정각을 기다리지
    않고 연결 누락을 잡을 수 있습니다. docs/impl/decisions/D-123-p4-start.md:17
  • [TP4108-R02] 높음 · e2e/scenarios/s11-two-person-confirm.spec.ts:66
    DATABASE_URL의 연결 옵션이 호스트나 포트를 덮어쓰면 비교를 통과해도 소유 계정의 UPDATE와 시나리오가 서로 다른 서버
    를 대상으로 할 수 있습니다. 접속 전에 PostgreSQL 클라이언트가 해석한 서버·포트·DB 이름을 비교하거나, 대상을 바꾸는
    연결 옵션을 거부해야 합니다. e2e/fixtures/scenario-db.ts:195, node_modules/pg-connection-string/index.js:40
  • **[TP4108-R03] 높음 · e2e/scenarios/s12-project-close
   TP4108-06    고침    tmod와 texp를 중지 계획·화면·응답에서 확인하고, 두 계정의 저장 상태를 다시 읽습니다.
  • [TP4108-R01] 높음 · e2e/scenarios/s11-two-person-confirm.spec.ts:76
    테스트가 expireAdminRequests를 직접 호출하므로 운영 레지스트리에서 org.admin_requests_expire가 빠져도 통과할 수 있
    습니다. D-123 ⑥에 따라 운영 레지스트리에서 해당 작업과 예약을 확인하고 등록된 핸들러를 실행하면, 정각을 기다리지
    않고 연결 누락을 잡을 수 있습니다. docs/impl/decisions/D-123-p4-start.md:17
  • [TP4108-R02] 높음 · e2e/scenarios/s11-two-person-confirm.spec.ts:66
    DATABASE_URL의 연결 옵션이 호스트나 포트를 덮어쓰면 비교를 통과해도 소유 계정의 UPDATE와 시나리오가 서로 다른 서버
    를 대상으로 할 수 있습니다. 접속 전에 PostgreSQL 클라이언트가 해석한 서버·포트·DB 이름을 비교하거나, 대상을 바꾸는
    연결 옵션을 거부해야 합니다. e2e/fixtures/scenario-db.ts:195, node_modules/pg-connection-string/index.js:40
  • [TP4108-R03] 높음 · e2e/scenarios/s12-project-close.spec.ts:81
    startCollab()은 준비 완료 뒤에야 핸들을 반환합니다. 준비 실패 후 도우미 내부의 종료 확인까지 실패하면 collab이
    null로 남고, beforeRestore는 살아 있을 수 있는 프로세스를 확인하지 못한 채 DB 복원을 허용합니다. 자식 프로세스를
    시작하는 즉시 핸들을 등록하고 복원 관문에서 종료를 확인해야 합니다. e2e/scenarios/collab-server.ts:30, e2e/
    scenarios/collab-server.ts:55
  9f32b47f의 git diff --check와 현재 worker dist/jobs/expiry.js의 문법 검사는 통과했습니다. worker 산출물은 이
  worktree에 있고, 패키지 의존성은 main 체크아웃을 가리킵니다. 읽기 전용 세션에서 빌드와 E2E는 재실행하지 않았으므로
  빌드 산출물의 최신성과 실행 결과는 독립적으로 확인하지 못했습니다.
```

## 재리뷰 2 (gpt-6.2-sol · medium, 커밋 103d14ac) — 통과(중간 1 → F-1424)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  • R01 일부 고침 · 최신 worker 빌드를 확인하고 운영 등록표의 핸들러를 별도 Node 프로세스에서 실행한다. 등록과 예약 검
    증 순서는 아래 후속 항목에 남았다.
  • R02 고침 · PostgreSQL 클라이언트가 해석한 호스트·포트·DB 이름을 비교하고, 대상을 바꾸는 URL 옵션을 거부한다.
  • R03 고침 · 시작 직후 확보한 핸들로 준비 실패 경로에서도 DB 복원 전에 프로세스 종료를 확인한다. onSpawn을 생략하는
    기존 호출의 동작은 그대로다.
  [TP4108-R201] 중간(후속) · e2e/scenarios/s11-two-person-confirm.spec.ts:121
  핸들러가 등록명·cron 검증(135행)과 DB 예약 검증(140행)에 앞서 실행된다. 예약이 잘못돼도 시험이 실패를 보고하기 전에
  요청을 만료시킬 수 있다. 수정 지시서의 R01 순서대로 등록과 예약을 확인한 뒤 핸들러를 실행하도록 옮긴다.
  git diff --check 통과. E2E는 재실행하지 않았다.
```
