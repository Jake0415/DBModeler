역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-403b.md(끝의 조정자 덧붙임 포함), docs/impl/decisions/D-038-model-import-apply-path.md, docs/arch/01-backend-architecture-v1.md §13
작업: T-P2-403b 리뷰 — 범위 `16dad0f...8abba2c`(worktree t-p2-403b, 브랜치 Jake0415/t-p2-403b). 공동 편집 + BE L3(collab 묶음 적용 끝점 — 내부 RPC · 한 DB 트랜잭션 · import_excel · restore · bulk 자리 / api 이음매 F-422 교착 해소 / model-doc batch-protocol · import-build). 44파일 +3123 −156.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 한 트랜잭션 · 잠금 순서(apps/collab/src/batch/tx.ts): 순서가 api(트랜잭션 A 커밋 → 포트 호출)와 교착을 만들지 않는지, 감사가 같은 트랜잭션인지(§13.5), 커밋 뒤에만 실제 문서 반영 · 방송, 실패 시 문서 · DB가 갈라지지 않는지, SET LOCAL statement_timeout · lock_timeout.
- 멱등 · 재시도 계약: requestKey(import_excel:{묶음}:{rev} · restore:{묶음}:undo:{rev}) 재요청 replayed — 근거 DB 행이 맞는지, 결과 불명(503 · 시간 초과) 복구가 이중 적용을 만들지 않는지, 409 plan_changed 1회 자동 재시도 조건.
- 내부 RPC 보안(apps/collab/src/rpc/server.ts): 공유 비밀 · timingSafeEqual · 401 본문 없음 · 바인드 호스트 기본값(0.0.0.0 — 외부 노출 위험?) · 본문 크기 제한 32 MiB · 형식 검사 · 재검사 판정(revoked · stale permission)이 api recheckActor와 같은 답인지.
- collab 저장 흐름: batchBegin(문서별 차례 · 쓰기 막기 · 대기열 비움) 동안 동시 편집 손실 · 순번 빈틈이 없는지, 정상 종료 처리, F-395 · F-420 · F-495(statement_timeout을 연결 매개변수로 · 적재 재시도).
- model-doc 변경(schema · snapshot · validate · deletion · import-build): F-417 선택 칸 추가가 기존 스냅샷 해시를 바꾸지 않는지(SCHEMA_VER 그대로), new-area-golden 정규화 동일, F-427 removeIds만 지움.
- api 변경(model-imports): 오류 코드 대응표 · COLLAB_RPC_URL 없을 때 409 collab_apply_pending 유지 · 권한 재검사(가드 + 서비스).
- 조정자 결정(지적하지 않음): ① worktree typecheck 실패는 F-397(main 빌드본) — main G4에서 확인. ② api ↔ collab 실제 연결 시험 대신 고정 예시 공유. ③ F-443 화면 몫 · F-389는 후속. ④ compose · nginx 환경 변수 반영은 P6(F-494와 함께). ⑤ 작업자 제안 ①~⑥은 followups로.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2403b-). 보고는 60줄 이내로. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
