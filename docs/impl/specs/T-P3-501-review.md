역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-501.md, docs/arch/01-backend-architecture-v1.md §13, 목업 docs/ux/mockups/outputs.html(118 ~ 127 · 카드들) + assets/app.js(산출물 부분), 결정 D-091(OUT-R04), docs/ux/29-rbac-r2.md(R-14)
작업: T-P3-501 리뷰 — git diff 12bd0313..fda125a3(101 병합 뒤 이 작업만). worktree t-p3-501. 계약 작업(domain · db 마이그레이션 0024 · OpenAPI 조각 · worker 의존성).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 종류 · 형식 · 입력 상수가 목업 outputs.html 카드 순서 · 이름 · 형식과 같은지, OpenAPI enum · DB 검사와 한 곳에서 맞는지.
- entityIds(F-808): scope area | pick, 1 ~ 2,000, 오류 코드(400) 계약이 일관된지.
- 개인정보 사유 감사: 사유 필수 조건(exportNeedsReason) · 역할 제한(PII_EXPORT_ROLES — PERMS 변경 없이) · 거절 시도 감사 · after 칸에 비밀 · 과다 정보가 없는지.
- 마이그레이션 0024: 기존 행 · 데이터를 깨거나 지우지 않는지, exports_guard 변경 · 검사 제약(NULL 통과 · coalesce) · GRANT가 맞는지, 롤백 · 기존 진행 중 행 영향.
- 공식 ERD 렌더 계약 · 일회 토큰 추천안(HMAC · 120초 · running일 때만)에 보안 구멍이 없는지(토큰 재사용 · 다른 export 접근).
- 잠금 파일 차이가 playwright-core 한 패키지 기록뿐인지.
- 시험이 실제 실패를 잡는지.
- 조정자 판단(지적하지 않음): 렌더 입력 API(GET exports/{id}/render-input) 없음 — 조정자가 501 보강으로 넣는다. PII 역할 제한을 domain 상수(PII_EXPORT_ROLES)로 둔 것은 조정자 채택. apps/api 계약 사본(outputs-contract.test.ts 2 실패)은 502 몫 — 501은 502와 함께 병합한다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3501-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
