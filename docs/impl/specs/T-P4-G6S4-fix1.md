# T-P4-G6S4 수정 1 — 리뷰 1 높음 6건(01 · 03 · 05 · 06 · 08 · 09)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-108, 브랜치 Jake0415/t-p4-g6s4(cf178434 위). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 1. 시험 작업 — 수정 2회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**(다른 작업자 5명이 함께 돈다). 유료 크레딧 명령(/usage-credits) 금지.

## 고칠 것(리뷰 1 원문은 아래)
- 01 BH-settings-024: 한 행만 바꿔 각 행의 ‘마지막 변경’을 그 행의 감사 기록과 대조. 운영 목표 부분은 fixme로 남겨 통과 집계에서 뺀다.
- 03 BH-settings-118: 사업 · 사용 기한이 있는 외주 계정을 API로 준비해 두 값까지 단언(중지 사유는 서버 칸이 없어 P5 — fixme 그대로).
- 05 BH-settings-126: 중지된 시스템 배정을 유지한 채 저장하는 사례 + 감사의 변경 전 · 후 역할을 단언.
- 06 BH-settings-127: 역할 제거와 담당 시스템 축소를 각각 시험하고, 회수된 세션의 응답과 브라우저의 로그인 화면 이동까지 확인.
- 08 BH-settings-130 · 137: 빠진 동작(삭제 버튼 · 이력 안내 / 중지 사유 · 결재 공백 경고)을 단언할 수 없으면 그 행의 통과 태그를 떼고 fixme(사유: 화면 · 계약 없음 — P5)로. 일부만 통과로 집계하지 않는다(D-094 §6).
- 09 BH-settings-079: DB UPDATE 대신 e2e/behaviors/p4-304-login-sso.spec.ts:156 선례(인증 유형 갱신 API + 모의 IdP)로 SSO Admin을 준비해 저장 거절 문구와 409 사유를 검증. 모의 IdP가 이 worktree에서 안 뜨면 고치지 말고 보고.
- 02 · 04 · 07(039 · 120 · 131 행)은 T-P4-G6S7이 같은 파일에서 고친다 — 이 행들은 손대지 않는다. 중간 10 · 11은 followups(손대지 않음).

## 범위(쓰기 허용)
e2e/behaviors/p4-g6s4-settings-org.spec.ts · p4-g6s4-settings-users.spec.ts(위 행만).

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update.

## 검사(G1)
- npm run typecheck · npm run lint · 두 E2E 파일 하나씩 --workers=1. RED 증거(일부러 깨서 실패). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
지적별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.

## 리뷰 1 원문
• 치명 0 · 높음 9 · 중간 2 · 낮음 0
  [TP4G6S4-01] 높음 · e2e/behaviors/p4-g6s4-settings-org.spec.ts:164 · BH-settings-024는 두 행을 동시에 바꿔 같은 값을 기
  대하므로 정책 전체의 수정일을 두 행에 표시해도 통과한다. 한 행만 바꿔 각 행을 감사 기록과 대조하고, 운영 목표는 fixme로
  남겨 통과 집계에서 제외한다.
  [TP4G6S4-02] 높음 · e2e/behaviors/p4-g6s4-settings-org.spec.ts:123 · BH-settings-039는 모델 최종 승인 변경과 감사를 검
  사하지 않는다. 시스템 탭의 변경과 감사를 추가하고, 운영 목표·기관 담당자 알림이 빠진 상태에서 행 전체가 통과로 집계되지
  않게 한다.
  [TP4G6S4-03] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:247 · BH-settings-118은 사업과 사용 기한 입력이 없어도
  통과한다. 사업과 기한이 있는 외주 계정을 열어 두 값까지 확인한다.
  [TP4G6S4-04] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:286 · BH-settings-120은 코드 ERP를 허용하고 권한 목록
  일부만 검사한다. 목업대로 통합ERP와 권한표 기준 목록 전체를 단언하고, 이름 표시 결함이 있는 동안 행 전체의 통과 태그를
  보류한다.
  [TP4G6S4-05] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:314 · BH-settings-126은 중지 시스템의 담당 유지를 검사
  하지 않고 역할 감사 사유는 →만 확인한다. 중지 시스템 배정을 유지하는 저장 사례와 감사의 변경 전후 역할을 단언한다.
  [TP4G6S4-06] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:361 · BH-settings-127은 역할 제거 뒤 API의 비정상 응답
  만 확인해 담당 시스템 축소가 세션을 유지하거나 브라우저가 로그인으로 이동하지 않아도 통과한다. 두 변경을 각각 시험하고
  회수 응답과 로그인 이동을 확인한다.
  [TP4G6S4-07] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:388 · BH-settings-131은 24시간 안내만 확인하고 업무 담
  당자를 초기화해 결재 역할 차단을 검사하지 않는다. 결재 계정에서 실제 만료와 비밀번호 변경 전 결재 차단을 검증하고, 알림
  결함이 남은 동안 전체 통과를 보류한다.
  [TP4G6S4-08] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:234 · BH-settings-130의 삭제 버튼·이력 안내와 BH-
  settings-137의 중지 사유·결재 공백 경고가 빠졌지만 두 행 모두 통과 태그가 붙는다. 해당 동작을 단언할 수 있을 때까지 행
  전체의 통과 태그를 보류한다.
  [TP4G6S4-09] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:505 · BH-settings-079는 DB UPDATE가 필요해 도달 불가로
  분류했지만, 지시서는 직접 INSERT를 금지하며 e2e/behaviors/p4-304-login-sso.spec.ts:156에 인증 유형 갱신과 모의 IdP 선례
  가 있다. 그 방식으로 SSO Admin을 준비해 저장 거절 문구와 409 사유를 검증한다.
  [TP4G6S4-10] 중간 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:456 · 잠금 해제·재사용·중지 감사는 다른 계정에 같은 동
  작이 기록돼도 통과한다. 감사의 target에 대상 계정 ID까지 확인한다.
  [TP4G6S4-11] 중간 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:282 · BH-settings-139는 삭제 화면 부재로만 분류했지만
  목업도 실행자 자신의 삭제 버튼을 숨기고 실행자를 Admin 수에 포함한다. 마지막 Admin 분기는 삭제 화면 부재와 구분해 도달

