역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-004.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-097-p3-004-undo-limits.md · D-095(덧붙임), docs/arch/01-backend-architecture-v1.md §13, 목업 docs/ux/mockups/approvals.html(820 ~ 860 · 940 ~ 960 실행 취소) + assets/app.js(결재 부분), docs/impl/followups.md의 F-690 · F-828 · F-642 · F-729 · F-754 · F-387 · F-366 · F-741 · F-437 · F-358 · F-1014 행
작업: T-P3-004 리뷰 — git diff b94bda99..89f2f0a0(501 병합 뒤 이 작업만). worktree t-p3-004. 계약 작업(domain · rules · OpenAPI 조각 · db 마이그레이션 0025).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 실행 취소: 판정 순서(UNDO_NONE · 403 · UNDO_LATER · UNDO_CHANGED · UNDO_EXPIRED · UNDO_APPLIED)가 목업 문구 · 상태 전이와 맞는지, 결정한 사람만 · 마지막 결정만 되돌리는지, 이력을 지우지 않는지, 감사 operation이 있는지.
- 반려 재검사 API(exclude · 400 · 409) · 클라이언트 사건 감사(권한 · 범위 403 · 횟수 제한 409 · 서버가 이름을 채움 — 위조 입력 불가)에 권한 · 보안 구멍이 없는지. PERMS를 바꾸지 않았는지.
- after 종류별 스키마(allOf if/then)가 옛 화면 키와 호환되면서 kind별로 하나로 판정되는지.
- 마이그레이션 0025: 기존 행 · 데이터를 깨거나 지우지 않는지, doc_history_act_ck · doc_items 색인 · exports_erd_meta_ck(NOT VALID · coalesce)가 맞는지, 진행 중 ERD 행 · 기존 완료 행 영향.
- 05-api-contract §1-1 한 줄이 D-095 덧붙임과 맞는지.
- 시험이 실제 실패를 잡는지.
- 조정자 판단(지적하지 않음): 5분 제한 · 최종 반영 되돌림 거부는 D-097 채택. real-contract 3 · catalog-fragment 1 실패(exportsRenderInput이 apps/api 문서에 아직 없음)는 502 몫. typecheck 8건은 main 옛 dist 환경 문제(F-397). 생성 타입 · apps/api 계약 사본은 005 몫.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3004-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
