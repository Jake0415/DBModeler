# T-P6-R05 수정 2 보강 — s08-ddl-gate-b 시험 자료 물리명(D-182)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit).** 수정 2 지시서(T-P6-R05-fix2.md)의 금지 사항 그대로. **E2E는 여유 메모리 5GB 이상일 때만**(3.5GB에서 돌린 일 반복 금지 — 모자라면 기다렸다 확인).

역할: 계약. 같은 회차(수정 2)의 보강 — 모델 claude-opus-5-5 · medium. worktree t-p3-107, 브랜치 Jake0415/t-p6-r05(16fc6757 위).

## 할 일
- 조정자 결정: **e2e/behaviors/s08-ddl-gate-b.spec.ts(실제 경로 확인)를 쓰기 범위에 추가**. fixRows의 ORD_NO · ORD_SEQ · ORD_DT를 사전 물리명 ORDR_NO · ORDR_SEQ · ORDR_DT에 맞춘다(수정 1의 model-g6b06 · req-g6b16-b와 같은 방식 — 추적 태그 · 단언 · 기대 경고 수는 그대로, 시험이 원래 확인하던 동작 유지).
- s08-ddl-gate-b 전체(9건)를 다시 돌려 통과 · 실패 · 건너뜀 보고. 다른 파일은 손대지 않는다.

## 제출
`npm run lint` · s08 E2E 결과. 커밋(🧪 test(e2e) + opus-5-5 medium · 수정 2 보강) 후 `worker_done`(지시 위반 자진 보고).
