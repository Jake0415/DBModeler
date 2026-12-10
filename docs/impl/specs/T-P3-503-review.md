역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-503.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-095-p3-501-outputs-contract.md · D-096-p3-502-erd-render-input-model.md · D-091(OUT-R04), 계약 packages/api-client/contract/fragments/outputs.openapi.json, 목업 docs/ux/mockups/outputs.html(118 ~ 127 pickEnt · 카드 · 187) + assets/app.js(산출물 부분), docs/ux/01-design-guide.md
작업: T-P3-503 리뷰 — git diff 2cd4c7a8..094bd7b9(501 병합 뒤 이 작업만). worktree t-p3-503. apps/web(산출물 화면 · 인쇄 전용 ERD 경로).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 카드 7종 · 형식 · 순서 · 문구가 목업과 domain EXPORT_KIND_SPECS에서 오는지(복사 없이), F-827 카드 전환 단언.
- 선택한 테이블(F-808): scope pick + entityIds(1 ~ 2,000, 지금 목록에 있는 것만), 전체면 보내지 않음, 트리 pickEnt 동작이 목업과 같은지.
- 권한: out.export 없음 · canExportKind 밖이면 흐리게 + 이유(목업 secBlocked 차례), 요청을 보내지 않는지, 403 안내, 개인정보 사유 상자(500자).
- 인쇄 경로 /print/erd/:exportId?rt=: 셸 · 세션 밖, 토큰을 한 번만 쓰는지(StrictMode 포함), 토큰이 주소창 밖(로그 · 기록 · Referer)으로 새지 않는지, credentials omit, __erdReady · __erdError 약속이 계약 오류 코드와 맞는지, 그림이 render-input model을 entityIds로 거르는지.
- 시험이 실제 실패를 잡는지(가짜 서버가 계약 응답 모양 · 권한을 따르는지).
- 조정자 판단(지적하지 않음): #o-pick 보조 체크 목록은 목업에 없지만 E2E(req-g6b16-c 419)가 #pn-out 안 물리명을 가정해 채택 — UX 확인은 followup. 물리 ERD의 DBMS 타입 칸 없음은 followup(계약 보강). typecheck 67건은 main 옛 dist · 502 전 생성 타입 환경 문제 — 병합 G4에서 판정. 브라우저 화면 비교 · E2E는 502 병합 뒤(504).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3503-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
