역할: reviewer
먼저 읽기:
- 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-038-review.md(리뷰 1과 조정자 판정)
- 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-038-fix1.md
- 목업 docs/ux/mockups/dictionary.html(232 · 299) + assets/app.js(688)
- 동작 목록 docs/impl/trace/behaviors/dictionary.json(BH-dictionary-031 · 036 · 040 · 041 · 042 · 045 · 216 · 219)

작업: T-P3-038 재리뷰 1 — git diff ee668b31..36224a3c(수정 1만). worktree t-p3-038. e2e.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3038-01 ~ 08이 고쳐졌는지(각각 고쳐짐 / 남음): 약한 단언이 실제 동작을 가르는 단언으로 바뀌었는가.
- DEFECT fixme 2건(036 칩 건수에서 원본 폐기 빠짐 · 216 결재 중 줄에 문서 번호 없음)과 042 자료 없음 fixme가 근거 있게 나뉘었는가. 목업 기준이 맞는가.
- 시험이 결과가 오기 전 상태로 통과하지 않는가(응답 기다림 · 결과 줄 확인).
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음):
  - DEFECT 2건은 F-1068 · F-1069(앱 수정 작업)로 넘겼다.
  - 042 시드 자료는 F-1070이다.
  - 041 tmod 시스템 선택지는 권한 범위라 결함이 아니다.
  - ‘V1’ · ‘v1’ 대소문자는 F-1071이다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3038-R1-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다.
- 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
