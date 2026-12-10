역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 이전 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F37-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F37-fix1.md, 결정 D-091 덧붙임 24
작업: T-P2-G6F37 재리뷰 1 — `git diff 6cf7e41f..0ad70052`(수정 1 커밋만 — main 병합 6cf7e41f 위). worktree t-p2-g6f37.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1)
- 이전 지적 TPG6F37-01 ~ 04가 고쳐졌는지 + 고친 부분만:
  - 01: req-g6b16-c SC-38 카드 전환 · aria-pressed/.on · #o-title 단언(outputs.html 40 ~ 46 · 65 · 185 ~ 187), OUT-R04 fixme는 선택 테이블 산출만 남았는지(제목 태그 P3).
  - 02: apply.sql.ts beforeFields(kind, op) — 종류별 FIELDS 허용 칸 + dom만, retire/delete는 머리 칸만. 내부 칸이 before로 새지 않는지, 정상 변경 신청의 이전 값이 빠지지 않는지(통합 시험 범위).
  - 03: appliedHistory why(마지막 승인 사유, 빈 값 null) — 덧붙임 24대로 계약 파일 변경 없음, 권한 범위 그대로(이력을 볼 수 있는 사용자만). historyRules fromDetailHistory why · rawBefore, toRow ‘(빈 문자열)’ · ‘(NULL)’ 구분이 이력 탭에만 적용되고 목록 변경 내역은 그대로인지, BH-dictionary-085 단언.
  - 04: MD-06 제목.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F37-R1-. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
