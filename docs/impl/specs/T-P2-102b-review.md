역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-102b.md, 결정 D-037
작업: T-P2-102b 리뷰 — 범위 `main...3012b84`(worktree t-p2-102b, 브랜치 Jake0415/t-p2-102b; 기준은 merge-base)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 결과 동일성: 빈 검색 cursor 가지별 limit(Merge Append), 순위 쪽 (rk, nlen) 경계 → C 정렬 선정렬 열쇠 → row_number() over (order by rk, nlen, name, id)로 진짜 순서. 순서 · 건수 · 쪽 · 1,000건 캡 · 금칙어 판정 · 종류 · 출처 필터가 고치기 전과 같은지(경계 행 · 동률 · offset 계산 rn > offset − 경계 앞 행 수의 off-by-one), 대조 시험(legacy SQL 사본 157 질의)이 충분한지.
- SQL 바인딩 · 주입 없음, 권한 · 응답 형식 변경 없음.
- 범위: apps/api만.
## 이미 판정된 것(지적하지 말 것)
- 5만 행 일부 soft 기준 초과 · 정렬 규칙(C/ICU) 변경은 조정자 판정으로 G6 재측정 · 계약 후속(F-372).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2102b-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
