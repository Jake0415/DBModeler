역할: reviewer
먼저 읽기: 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-014a.md, 계약 packages/api-client/contract/fragments/model-p3.openapi.json, docs/arch/01-backend-architecture-v1.md §13
작업: T-P3-014a 리뷰 1 — worktree t-p3-014a, `git diff b6c8e35f..d8360fb1`(생성물 제외)
모델 · effort: gpt-6.2-sol · medium

## 볼 것
- common/idempotency.interceptor.ts의 IdempotencyBody: 기존 operation의 멱등 지문이 바뀌지 않는지(배포 중 저장된 지문 포함), 같은 키 · 다른 본문을 같은 본문으로 잘못 보는 길이 없는지.
- 완전히 지우기 · 물리에 반영: 권한(가드 + RPC 직전 재검사) · 담당 시스템 · 보관 영역 · 감사 · collab 실패 처리.
- 전체 검색: 열람 범위가 쪽 제한 · 커서 · 개수 전에 걸리는지, 문서 · 사전 · 모델 세 묶음 모두 열람 밖 정보가 새지 않는지, 커서 조작, like 특수 문자, 느린 질의.
- 물리 기준 · 사전 연결 · 사람 이름: 못 보는 영역 · 버전의 존재가 드러나지 않는지, 개인정보(이름 외) 노출.
- editorCount: 시스템 목록에서 시스템 수만큼 질의를 반복하지 않는지, 값이 맞는지.
- 시험이 실제 실패를 잡는지.
- 조정자 판단(지적하지 않음): editorCount 열람자 노출 승인 · 모델 검색 커서가 위치 기반 · collab 실제 연동은 013.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3014a-, 파일:줄 · 문제 · 근거 · 제안. 14줄 이내.
