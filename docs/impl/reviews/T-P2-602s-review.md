치명 0 · 높음 5 · 중간 0 · 낮음 0

[TP2602s-01] 높음 · [std-judge.ts:128](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/std-judge.ts:128)  
문제 — 연결 신청을 찾지 못해도 `T-WAIT`가 되어 표준 차단이 풀립니다. 조회는 문서의 종류와 해당 용어 항목도 확인하지 않습니다. 새 API 통합 시험은 용어 항목이 없는 결재 문서로 통과를 단언합니다.  
근거 — F-572, 설계 §13.1·§13.3, UX §5.6.1의 동일 용어 신청 연결.  
제안 — 해당 종류와 이름의 사전 신청 항목이 확인될 때만 연결을 인정하고, 잘못된 연결을 신청·승인 재검사에서 차단하는 회귀 시험을 추가합니다.

[TP2602s-02] 높음 · [std-judge.ts:126](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/std-judge.ts:126)  
문제 — 예외 사유가 없거나 공백만 있어도 `X-EX`로 통과합니다. 신청 기록에는 빈 사유가 들어갈 수 있고 승인 재검사도 같은 판정을 사용합니다.  
근거 — UX §5.3의 예외 사유 입력과 결재 예외 목록, 설계 §13.3.  
제안 — 공용 판정에서 공백을 제거한 뒤 사유가 남아 있는 경우에만 예외를 인정합니다.

[TP2602s-03] 높음 · [std-judge.ts:125](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/std-judge.ts:125)  
문제 — `s=ok` 판정은 문서의 `term`을 확인하지 않습니다. 실제 사전 연결이 없어도 이름 규칙을 충족하면 `OK`가 될 수 있습니다. worker는 같은 `term`을 투영에 기록하므로 연결 표시와 판정 근거가 어긋납니다.  
근거 — D-050의 표준 용어 연결, 설계 §13.3의 원본 사전 재계산.  
제안 — API와 worker가 연결 용어 ID를 같은 규칙으로 조회하고, 공용 판정에서 용어 종류·상태·속성과의 일치를 확인합니다.

[TP2602s-04] 높음 · [std-marks.ts:104](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/model-doc/src/std-marks.ts:104)  
문제 — 문서 검증은 속성 ID를 엔터티 안에서만 구분하지만, `toDdlExtra`는 엔터티 구분 없이 속성 ID로 표시를 저장합니다. 서로 다른 엔터티에 같은 속성 ID가 있으면 표시가 덮이거나 표시 없는 속성에도 적용됩니다.  
근거 — F-572의 속성별 표준 판정, 설계 §13.1의 문서 구조 무결성.  
제안 — 판정과 투영에서 속성을 일관되게 식별하고, 같은 속성 ID를 가진 두 엔터티의 표시가 섞이지 않는지 검증합니다.

[TP2602s-05] 높음 · [context.ts:29](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/apps/worker/src/judge/context.ts:29)  
문제 — 문서 표시가 worker 판정 결과를 바꾸지만 `JUDGE_RULES_VER`가 그대로입니다. 기존 투영이 `fresh`이고 원본과 세대가 같으면 스캔이 재구축을 건너뛰어 API와 `attr_idx`의 판정이 달라질 수 있습니다.  
근거 — 설계 §13.3, T-P2-502의 규칙 판 변경 시 전체 재구축 조건.  
제안 — 규칙 판을 올리고, 이전 판의 `fresh` 투영이 새 판정으로 갱신되는지 DB에서 단언합니다.

신청·비교 기준·승인 재검사·worker의 필드별 병합은 일치합니다. 해시 계산 경로는 유지되며, 표시 없는 문서의 비교와 신청 기록은 기존 시험에서 확인합니다. 추가 통합 시험은 결재·버전·`attr_idx`를 직접 조회하며, 검토한 설정과 시험에서 숨은 건너뛰기는 발견하지 못했습니다. 저장소에서 `T-P2-602s.md`를 찾지 못해 대화에 제공된 지시를 적용했습니다. 정적 검토와 `git diff --check`를 수행했으며 시험은 실행하지 않았습니다.

**outcome `failed`**