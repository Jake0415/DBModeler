역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-301-fix1.md
작업: T-P2-301 재리뷰 1 — 범위 `0b87d11...3f1ae6a`(worktree t-p2-301)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2301-01: 막힌 테이블 선택 요구(needChoice)는 새 영역만, 기존 영역은 자동 제외 + 정상 테이블 적용(domain importCommitGate · 조각 예시 · 시험).
- TP2301-02: 테이블 논리명 · 설명 대안 두 목록(값 · 출처 행), 경고 문구 자리표시 ‘비교 행’ · ‘채택 첫 행’ 구분(목업 import-excel.html 315 · 566 · 576줄 문구).
- TP2301-03: ImportBasis에 명명 템플릿 id + 버전, 타입 매핑 rev(실제 칸과 일치) · IMPORT_PLAN_CHANGED 비교 포함.
- TP2301-04: 저장 계획에 일치 대상 전체 · 되살리기 출처, planSignature 범위가 목업 planSig와 같음, 응답은 열람 범위로 거른 모양(ModelDefPlanView)과 저장 모양 구분.
- TP2301-05: 업로드 지문 = 파일 SHA-256 + 정규화 target · areaId · areaName, domain 도우미 · 409 예시.
- TP2301-06: x-errors 보강.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. TP2301-07(F-385) · 08(skip 수용)은 보지 않는다. 0008은 이번에 바뀌지 않았다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2301-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
