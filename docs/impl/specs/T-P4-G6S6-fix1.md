# T-P4-G6S6 수정 1 — 리뷰 1 높음 01(MS 상태 시험 단언)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-110, 브랜치 Jake0415/t-p4-g6s6(864b367c 위). worktree-env는 이미 했으면 다시 하지 않는다.
- 모델 claude-opus-5-5 · medium · 수정 1. 시험 작업 — 수정 2회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**(다른 작업자 4명이 함께 돈다). 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지.

## 고칠 것
- [TP4G6S6-01] e2e/states/mockup-states.spec.ts: MS-audit-1 · login-3 · mypage-1 ~ 3 · settings-2/3을 대표 문구만이 아니라 각 상태 영역 전부로 단언 — DA 감사 표, SSO 오류 배너와 오류 ID, 프로필 읽기 전용 칸, 내 신청 요약과 행, 알림 설정 표, 활성 시스템 탭과 내용(목업 각 화면 기준, D-094 §6). 제품이 목업과 달라 실패하면 단언을 낮추지 말고 그 행을 fixme(사유: 제품 결함 — 목업 줄)로 돌리고 보고.
- 02 ~ 07은 T-P4-G6S9가 같은 파일에서 고친다 — p4-g6s6-std-common · p4-g6s6-notify-cand는 손대지 않는다. 중간 08 · 09는 followups.

## 범위(쓰기 허용)
e2e/states/mockup-states.spec.ts(위 행만).

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · main 병합/push · E2E 직접 DB insert/update.

## 검사(G1)
- mockup-states.spec.ts --workers=1(해당 행 -g로, 마지막에 파일 전체 한 번). RED 증거(일부러 깨서 실패). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
행별 고친 내용 · RED 증거 · 새 fixme(제품 결함) · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.

## 리뷰 1 원문
• 치명 0 · 높음 7 · 중간 2 · 낮음 0
  • [TP4G6S6-01] 높음 · e2e/states/mockup-states.spec.ts:9 · 감사 표가 빠지거나 SSO 실패 배너가 사라져도 통과할 수 있고,
    마이페이지 3종과 시스템 설정도 대표 문구만으로 통과한다. D-094 §6에 맞춰 DA 감사 표, 오류 배너와 ID, 프로필 읽기 전용
    필드, 내 신청 요약과 행, 알림 설정 표, 활성 시스템 탭과 내용을 각 영역에서 단언한다.
  • [TP4G6S6-02] 높음 · e2e/behaviors/p4-g6s6-std-common.spec.ts:74 · BH-004는 도메인 값과 ‘신청 중’을 검증하지 않고, 코
    드값 수는 부분 일치로 통과한다. 목업 240~243줄에 맞춰 신청 중 자료와 실제 도메인·건수를 단언한다.
  • [TP4G6S6-03] 높음 · e2e/behaviors/p4-g6s6-std-common.spec.ts:162 · BH-005는 첫 검색 결과가 남아 있어도 후속 입력이 통
    과하고, 연결 용어 이름·약어와 여러 단어 검색을 검증하지 않는다. 목업 231줄에 맞춰 입력마다 응답 완료 후 기대 행 ID를
    비교한다.
  • [TP4G6S6-04] 높음 · e2e/behaviors/p4-g6s6-std-common.spec.ts:114 · BH-008은 화면에 잘못 표시된 연결 용어 수로 합계를
    계산해 같은 오류를 통과시키고, 검색 조건 칩의 표시·제거를 확인하지 않는다. 목업 245~248줄에 맞춰 시드에서 합계를 구하
    고 검색 칩을 단언한다.
  • [TP4G6S6-05] 높음 · e2e/behaviors/p4-g6s6-std-common.spec.ts:221 · BH-034 태그는 목업 전용 고정 예시 행에 붙었지만 시
    험은 실제 원본 비교를 검증한다. trace/behaviors/std-common.json:475의 목업 전용 근거에 따라 실제 파일 비교는 별도 제
    품 시험으로 유지하고 추적 행 판정을 정리한다.
  • [TP4G6S6-06] 높음 · e2e/behaviors/p4-g6s6-notify-cand.spec.ts:100 · MD-27은 최종 승인·회수 뒤 신청자와 앞 단계 결재자
    에게 알림이 빠져도 통과한다. 30-metadata-design.md:139에 따라 결과·회수와 참조 알림을 기존 메일 시험과 함께 검증한다.
  • [TP4G6S6-07] 높음 · e2e/behaviors/p4-g6s6-notify-cand.spec.ts:27 · worker 종료를 확인하지 않은 채 DB 복원이 시작될 수
    있다. 시나리오 정리 계약에 맞춰 이 파일과 공통표준 034에서 stopImportWorkerAndWait로 종료를 확인한 뒤 복원한다.
  • [TP4G6S6-08] 중간 · e2e/behaviors/p4-204-mypage.spec.ts:566 · 첫 이동을 잡아 URL 덮어쓰기 경합은 해소했다. 트리 강조
    는 최근 영역 저장 확인보다 앞설 수 있으므로 두 파일에서 저장 완료를 기다리고 첫 이동의 경로와 area를 함께 단언한다.
  • [TP4G6S6-09] 중간 · e2e/rbac/p4-bypass.spec.ts:763 · R-26은 미리보기 후 표준 맞추기로 모델도 바꾼다. 표준 맞추기를 미
    리보기 앞으로 옮기고, 잠금 거부 뒤 묶음과 버전 상태에 더해 가져온 모델 내용도 확인한다.
  공통표준 소관기관 표시 두 건의 기대값, MS-settings-1과 MD-43의 fixme 사유, BH-candidates-022·BH-uploads-029의 단위 시험
  유지 판단은 소스와 일치한다. F-1497·F-1499는 API로 자료를 준비하고 공통 훅으로 DB를 복원한다. 지정 diff를 정적으로 검토
  했고 E2E는 재실행하지 않았다.

