역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-501.md · T-P2-501-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-501-review.md
작업: T-P2-501 재리뷰 1 — 범위 `7a7b28b...1ed7b9e`(worktree t-p2-501, 수정 1 커밋). **속도 규칙 1: 이전 지적(TP2501-01 ~ 07)이 고쳐졌는지 + 고친 부분만 본다.** 새로 나온 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01 · 02(묘비 표 model.judge_gone 신설 — 권한 · CASCADE · 정리) · 03(유효 원본 = model_versions 상태 FOR SHARE) · 04(markJudgeHead basis 필수 · 한 문장 조건부 UPDATE) · 05 TRUNCATE * 해석 · 06 단어 이름 키 정규식(~*) — 정규식 메타 문자 이스케이프 · 성능 · 오탐 / 07 조각 if/then 18개 · alignWasMissing.
- 0013 수정이 0000 ~ 0012 · snapshot · journal과 맞는지(새 표 judge_gone 포함). 데이터를 지우는 변경 없음.
- 조정자 결정(지적하지 않음): real-contract 1 실패는 기준점 차이(병합 뒤 G4 확인). 09는 F-524.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n(치명 n · 회귀 높음 n) 또는 통과, 이전 지적마다 고침 / 안 고침(일부) 판정 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2501-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
