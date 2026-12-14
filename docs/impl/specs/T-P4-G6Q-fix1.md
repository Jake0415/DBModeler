# T-P4-G6Q 수정 1 — 리뷰 1 높음 1(TP4G6Q-01 엑셀 가져오기 E2E 저장 안 됨 단언)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만). 도구 · 운영 성격 — 회차: 수정 1(최대 2), 모델 claude-opus-5-5 · medium.
- worktree t-p3-111, 브랜치 Jake0415/t-p4-g6q(지금 e32ee651). DB는 이 worktree 것만.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(전문)
```
• 치명 0 · 높음 1 · 중간 2 · 낮음 0
  • [TP4G6Q-01] 높음 · e2e/behaviors/p4-008-excel-import.spec.ts:353 · 미리보기 요청과 오류 표시만 확인해, 뒤이어 실제
    저장 요청이 나가도 통과할 수 있습니다. 목업 E-08과 D-094 §6에 맞춰 서버에서 2행을 다시 읽고 원래 용어명이 유지되는
    지 단언하세요.
  • [TP4G6Q-02] 중간 · e2e/behaviors/p4-205-approvals-deleg.spec.ts:122 · 문서는 시험별로 만들지만, 활성 위임이 있으면
    앞 시험이 만든 위임을 재사용합니다. F-1440에 맞춰 각 시험이 API로 기존 위임을 종료하고 자기 위임을 생성하게 하세
    요.
  • [TP4G6Q-03] 중간 · e2e/behaviors/p4-307-notice-mail.spec.ts:44 · 같은 수신자에게 최근 도착한 다른 메일로도 준비 대
    기가 끝날 수 있습니다. F-1438의 준비를 확인하려면 테스트 발송 제목을 일치시키고 발송 전에 확인한 메일 ID를 제외하
    세요.
  변경된 9개 파일은 모두 테스트 파일입니다. F-1382의 KST 상대 날짜와 git diff --check를 확인했습니다. 테스트는 재실행
  하지 않았으며, F-1403의 기존 경합은 커밋 기록에서도 재현되지 않았습니다.
```

## 고칠 것
- TP4G6Q-01만: e2e/behaviors/p4-008-excel-import.spec.ts:353 근처 — 목업 E-08대로 오류가 난 뒤, 서버 API로 그 2행(용어)을 다시 읽어 원래 용어명이 그대로인지 단언하고, 저장(반영) 요청이 나가지 않았음도 단언. 기존 단언은 그대로. DB 직접 조회 · insert 금지(API로 읽기).
- RED 증거: 시험 안에서 일부러 저장 요청을 보내거나 기대 용어명을 바꿨을 때 실패하는지(되돌린 뒤 GREEN).
- 중간 02 · 03은 조정자가 followups로 넘김 — 손대지 않는다.

## 검사(G1)
- npm run typecheck · npm run lint · E2E p4-008-excel-import --workers=1(여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
