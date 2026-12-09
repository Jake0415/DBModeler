역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F10-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F10-fix1.md(조정자 판정 — 01 ~ 03 고침, 04 계약 묶음, 05 넘김 + 함께 할 것 4건), 작업자 보고 C:/Users/ysh/AppData/Local/Temp/claude/s/307493974285/scratchpad/T-P2-G6F10-fix1-report.md
작업: T-P2-G6F10 재리뷰 1 — 수정 커밋 `ab595ef2`만 본다(`git show ab595ef2`). main 받기 커밋 `e0a3516d`는 보지 않는다. worktree t-p2-g6f10.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 03이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. 함께 할 것 4건(535 묶음 수 · ddl-027 schema_name · system-076 reviewDocId · system-014 noEditor)은 지시서대로인지.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). 04 · 05는 다시 적지 않는다.
## 중점
- 01 · reviewDocId: 진행 중 문서 번호가 결재 열람과 **같은 판정 함수**를 지날 때만 나가는지 — 목록 · 한 건 · 만들기 · 고치기 · 중복 응답 · 동시 신청 재판정 모든 길. 볼 수 없는 계정에 번호가 새는 길이 남았는지.
- 03: collab 고정 단계 not_edit 거부를 다시 읽어 CONFLICT_DUPLICATE로 바꾸는 조건(not_edit + 버전이 edit 아님 + 진행 중 문서), 그 밖의 거부는 원래 변환인지, 경합에서 두 건 모두 201이 되는 길.
- 02: [v<n+1> 작업 시작] — 권한(model.edit · 담당 범위)이 PERMS 판정 그대로인지, 중복 클릭 막기, 실패 알림(403 · 409 · 네트워크), 이동 경로(목업 go(model.html?area=)), Idempotency-Key.
- 535: 네 묶음 수 합 = block · warn(같은 검사 결과에서 셈 — F-734 파서가 메타를 버리는 길).
- ddl-027: 사본 schema_name 저장 · 출력 기준(옛 사본 null이면 지금 스키마). 파일 이름은 지금 스키마(작업자가 정함 — 맞는지 의견만).
- 014 noEditor: 만들기 201에만, 활성 계정 기준.
- 조정자가 아는 것(지적하지 않음): 합격 E2E 미판정(worktree 시드 템플릿 없음 — 병합 뒤 main에서 돈다).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F10-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
