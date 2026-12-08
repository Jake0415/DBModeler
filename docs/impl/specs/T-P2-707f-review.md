역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-707f.md, followups F-501 행, docs/ux/26-*.md §8-1 · §8-2(되살리기 · 취소 원칙)
작업: T-P2-707f 리뷰 — 범위 `2de0b77...5a01297`(worktree t-p2-707f, 브랜치 Jake0415/t-p2-707f). 공용 빌더 packages/model-doc/src/import-build.ts buildImport — 다시 가져오기 때 지운 관계를 같은 id로 되살림(F-501) + 단위 · collab 통합 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 짝짓기 기준(부모 · 자식 · FK 짝 속성 id)이 맞는지: 같은 두 테이블 사이 FK 둘 · 자기 참조 · 부모만 되살림 · 자식만 되살림 · 파일에서 FK 짝이 바뀐 경우 · 이미 살아 있는 같은 관계가 있을 때 중복이 생기지 않는지.
- 되살린 관계 칸(kind · opt · card · imp · 이름) 덮어쓰기 규칙이 26 §8-2 · 목업과 맞는지, imp(묶음 소속)가 새 묶음으로 바뀌어 뒤 묶음 취소에서 다시 제자리 지움되는지.
- 새 영역 경로(apps/api가 같은 빌더 사용)에 동작 변화가 없는지.
- 시험 강도: 통합 시험이 실제 Y.Doc · DB 상태를 단언하는지, 통과만 하는 시험이 없는지.
- 조정자 결정(지적하지 않음): F-501 (4) restore why 'new-relation' 구분 · 확정본 되살리기 관계 id 잇기는 이번 범위 밖.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2707f-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
