# T-P4-207b 수정 2 — 재리뷰 1 TP4207b-03 일부(CSV 전체 단언) + main G4 7회째 통합 실패 1건

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be(시험)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-110, 브랜치 Jake0415/t-p4-207b(지금 커밋 5b5331d0 위에 이어서). DB는 이미 배정됨 — -Reset 하지 않음.
- 모델 claude-opus-5-5 · medium · 회차 수정 2. 제품 작업.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 재리뷰 1 결과(Sol medium)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • TP4207b-02 고침 · 결재 상세의 before·after는 조회 범위 밖 코드만 가립니다. 범위 안 코드와 내부 사용자의 원문은 유지되
    며, 목록·이력·내려받기·알림에서 이번 수정으로 추가된 노출은 코드에서 확인되지 않았습니다.
  • TP4207b-03 일부 · 높음 · apps/api/test/integration/p4-202.test.ts:710 · 목록과 XLSX는 대상 행을 확인합니다. CSV는 대
    상 줄을 먼저 확인하지만, 기존의 전체 CSV 검사도 대상 줄로 좁혀 다른 줄에 RQMS가 노출돼도 통과합니다. 대상 줄 단언을
    유지하면서 외주 CSV 전체의 RQMS 부재 단언을 복원하세요.
  • [TP4207b-R01] 중간(후속) · apps/api/test/integration/p4-202.test.ts:735 · 결재 상세 시험만 실행하면 앞 시험이 문서를
    만들지 않아 404로 실패합니다. 두 시험의 문서 준비를 공통 beforeAll로 옮기세요.
  커밋 5b5331d0을 정적 검토했습니다. 통합 시험은 실행하지 않았습니다.
```

## 조정자 판정
- TP4207b-03 일부(높음): 막는 실패 — 고친다.
- TP4207b-R01(중간): followups F-1485 — 이번에 고치지 않는다.
- main G4 7회째 통합 실패: apps/api/test/integration/approvals-g6f11.test.ts:200 ‘결재 칩에는 넣지 않는다(자기 승인 칩이 따로)’ — expected true to be false. 목업 docs/ux/mockups/audit.html:53은 결재 이력 행을 f = 'appr' + (h.self ? ' self' : '')로 두어 자기 승인 행이 ‘자기 승인’ 칩과 ‘결재’ 칩 **둘 다**에 나온다(82줄 r.f.split(' ').includes(kind)). APL(T-P4-APL, apps/api/src/audit/kinds.ts:106 APPR_AUDIT_ACTS)이 목업대로 바꾼 것이 맞고, 옛 시험 기대가 낡았다 — 시험을 목업대로 고친다(제품 코드 수정 없음).

## 고칠 것
1. TP4207b-03: apps/api/test/integration/p4-202.test.ts:710 근처 — 외주 CSV에서 대상 줄 존재 단언은 그대로 두고, 외주 CSV **전체**에 범위 밖 코드(RQMS)가 없다는 단언을 되살린다(대상 줄로 좁히지 않음). RED 증거: 다른 줄에 RQMS를 넣었다고 가정한 기대로 실패 확인 후 되돌림(또는 가림을 잠시 끄고 실패 확인).
2. approvals-g6f11.test.ts:200: ‘결재’ 칩(kind=appr) 목록에 자기 승인 행이 **있음**을 단언(목업 audit.html:53 · 82 주석과 함께). kind=self 목록 단언(196 ~ 198줄)은 그대로. 단언을 약하게 하지 않는다 — 대상 문서의 자기 승인 행이 정확히 한 건 있음.
- 제품 코드(apps/api/src)는 바꾸지 않는다. 바꿔야 할 것 같으면 고치지 말고 보고.

## 범위(쓰기 허용)
apps/api/test/integration/p4-202.test.ts · apps/api/test/integration/approvals-g6f11.test.ts.

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run test:integration -- p4-202 approvals-g6f11(여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.
