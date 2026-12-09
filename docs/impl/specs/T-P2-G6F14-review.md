역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F14.md, packages/rules/src/dict-check.ts(CheckCtxInput · 27줄), apps/api/src/dict/dict-check.ctx.ts(서버 빌더)
작업: T-P2-G6F14 리뷰 — 범위 `827fb36...25f6a60`(worktree t-p2-g6f14, 브랜치 Jake0415/t-p2-g6f14). 계약 L2: 새 조각 GET /api/v1/dictionary/check-context + 조각 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 응답 모양이 CheckCtxInput(batch · self 제외)과 같은지, 서버 빌더가 실제로 채울 수 있는 칸인지(빌더와 어긋나는 칸).
- 권한 · 노출: dict.request · 볼 수 없는 문서 doc:null · 없는/범위 밖 시스템 403 FORBIDDEN_SCOPE(존재 숨김) · 결재 중 항목에서 새면 안 되는 칸.
- 오류 코드 · ETag/304 · 캐시 머리가 기존 조각 규칙과 같은지.
- 시험 강도: 형 대응 시험이 실제로 어긋남을 잡는지.
- 조정자 결정(지적하지 않음): 생성물(apps/api openapi · src/generated)은 G6F11 BE 구현 때 갱신. 같은 이름 용어 · 엔터티 · 코드는 싣지 않음(POST /check가 판정).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPG6F14-). 보고는 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
