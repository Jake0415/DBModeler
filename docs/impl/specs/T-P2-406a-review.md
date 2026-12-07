역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-406a.md
작업: T-P2-406a 리뷰 — 범위 `774ee92...7cd9ba7`(worktree t-p2-406a, 브랜치 Jake0415/t-p2-406a). 계약 L1 의존성 작업(도구 성격 — 수정 2회까지).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 고른 판이 설계 docs/arch/01-backend-architecture-v1.md §14(그리고 §13)와 맞는지: @xyflow/react 13.x(13.0.3) · elkjs 0.12.x(0.12.2) · yjs(packages/model-doc과 같은 한 벌 13.6.x, 중복 설치 없음) · @neodb/model-doc 0.1.0(작업공간 의존).
- package-lock.json: 새 패키지만 더해졌는지, 기존 패키지 판이 바뀌지 않았는지(dev 표시 변경만 허용), 저장소 밖 · git URL · 이상한 resolved 주소 없음, integrity 있음.
- peer 의존: @xyflow/react ↔ React 19 충돌 없음.
- 루트 vitest.config.ts 별칭 '@neodb/model-doc' 이 packages/model-doc 원본을 가리키는지, 다른 별칭과 충돌 없는지. apps/web tsconfig에 paths 없이 build · typecheck가 되는 근거(dist 타입)가 맞는지.
- apps/web/test/model-deps.test.ts: 실제로 네 의존을 import해 확인하는지(빈 시험 아님).
- 제품 코드(apps/web/src) 변경 없음.
- 참고(지적 아님): React Flow를 jsdom에서 그릴 때 ResizeObserver · DOMMatrixReadOnly 보충은 406이 맡는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · npm ls만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2406a-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
