역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-501-review.md(리뷰 1과 조정자 판정), 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-501-fix1.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-095-p3-501-outputs-contract.md
작업: T-P3-501 재리뷰 1 — git diff fda125a3..919fab3a(수정 1만). worktree t-p3-501. packages/domain · db(0024) · api-client 계약 조각.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3501-01 ~ 04가 고쳐졌는지(각각 고쳐짐 / 남음): 01 HMAC { exportId, nonce, exp } · 경로 id 일치 · render_nonce 원자 소비(running 조건 UPDATE 1행) — 동시 2회 · 재사용 · 다른 id 거절, 02 물리 ERD + 개인정보 열이면 사유 필수, 03 사유 500자 검사를 INSERT 트리거로 — 기존 긴 사유 행이 있어도 0024 적용 · 진행 중 행 상태 전이 유지, 04 entityIds 길이 상한 제거(model-doc가 id 길이를 묶지 않음) · 빈 문자열만 거절.
- 렌더 입력 API(GET /exports/{id}/render-input?rt=, x-perm @public · security []): 토큰 없이 · 위조 토큰으로 다른 모델 데이터를 볼 수 없는지, 오류 코드가 정보 노출(존재 여부)을 최소로 하는지, render_nonce가 API 응답 · 감사에 새지 않는지.
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. 중간 05 · 06은 F-1014 · F-1015.
- 조정자 판단(지적하지 않음): apps/api 실제 문서에 exportsRenderInput이 없어 생기는 catalog-fragment · real-contract 시험 4건 실패는 502 몫(501 · 502 함께 병합). @public을 로그인 전 흐름 밖에 쓴 것은 조정자가 D-095에 기록.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3501-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
