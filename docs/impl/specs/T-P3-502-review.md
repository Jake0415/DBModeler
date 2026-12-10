역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-502.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-095-p3-501-outputs-contract.md(덧붙임 포함) · D-096-p3-502-erd-render-input-model.md · D-091(OUT-R04), docs/arch/01-backend-architecture-v1.md §13, 계약 packages/api-client/contract/fragments/outputs.openapi.json, docs/ux/29-rbac-r2.md(R-14), 목업 docs/ux/mockups/outputs.html(카드들) + assets/app.js(산출물 부분)
작업: T-P3-502 리뷰 — git diff daad103d..24ae7d86(501 병합 뒤 이 작업만). worktree t-p3-502. apps/api · apps/worker + D-096 계약 보강(outputs.openapi.json ErdRenderInput.model · domain · 생성 타입).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 렌더 입력 API(@Public): 토큰 검사(서명 시간 일정 비교 · 경로 id 묶음 · 만료 · running만 · 일회 소비 원자성)가 행 조회 전에 끝나는지, 다른 export · 재사용 · 경쟁(동시 두 번) 구멍이 없는지, 비밀(ERD_RENDER_SECRET · 개발 파생 값)이 로그 · 응답에 안 나가는지, 운영에서 비밀 없으면 거절하는지, render_nonce가 응답에 안 나가는지.
- ExportCreate 판정 순서 · 오류 코드가 계약 · 지시서와 맞는지, 개인정보 역할 · 사유 감사(거절도 감사 · after에 entityIds · reason 없음 — F-1015), 받기(download)도 역할 재검사.
- 생성기: 종류별 시트 · 열이 목업 카드 설명과 맞는지, entity_ids 거르기, ‘검토용 — 승인 전’ 표시, 변경 이력 짝 맞추기, 사본(?snap=) 기준.
- 공식 ERD 헤드리스 렌더: 실패 · 시간 초과 · __erdError 처리(파일 · nonce 비움), 경로 · 쿼리 주입, 브라우저 정리(누수).
- D-096 계약 변경: model 칸 스키마가 additionalProperties · 필수 칸 · 예시와 일관된지, 바뀐 생성 타입이 조각과 같은지, 허용 범위 밖 packages 변경이 없는지.
- 시험이 실제 실패를 잡는지.
- 조정자 판단(지적하지 않음): 503 인쇄 화면과의 약속 차이(503은 svg#erd · __erdReady = ErdRenderMeta · __erdError = {status, reason}, 502는 svg[data-erd-root] · __erdReady.pages · __erdError 문자열)는 조정자가 두 작업 수정 회차에서 맞춘다. 렌더 입력 응답 크기 상한 · 압축 없음은 followup. 운영 설정(ERD_RENDER_SECRET · ERD_PRINT_ORIGIN · CHROMIUM_PATH) · docker · 글꼴은 P6(F-1024). 표제란 승인자 이름은 followup. typecheck 75건은 main 옛 dist 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3502-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
