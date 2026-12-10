역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-011.md, 완료 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-011-report.md, docs/arch/01-backend-architecture-v1.md §13(먼저)
작업: T-P3-011 모델 · 판정 계약 보강 리뷰 — `git diff 4cf4e49e...HEAD`(커밋 61dddb61 하나, 701은 이미 통과). worktree t-p3-011.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- **마이그레이션 0028**: 기존 행을 깨거나 지우지 않는지(attr_idx 유일 색인이 기존 중복 자료에서 실패하지 않는지 · 채우기 규칙 · GRANT), ensure_events_partition 다시 만들기가 원래 동작 · 보안(SECURITY DEFINER · 검색 경로)을 지키고 duplicate_table만 삼키는지.
- **완전히 지우기 계약**: 권한(model.edit) · 영역 열람 · 상태(결재 잠금) · 멱등 · 409 조건에 구멍이 없는지, 되살릴 수 없는 삭제가 감사에 남는지.
- **전체 검색 계약**: 열람 필터 — 볼 수 없는 문서 · 엔터티의 존재 · 건수가 새지 않는지.
- **판정**: 새 선택 입력이 없을 때 정말 지금과 같은 결과인지, judgeDictOf · goneTermNames · complianceJudgeByEnt · stdJudge 엔터티 행이 사양(F행)과 맞는지.
- role-changed · plan-context 공용화가 기존 호출부와 맞는지.
- 시험이 실제 실패를 잡는지, 추적 태그가 실제 단언과 맞는지(계약만으로 화면 행을 덮었다고 하지 않는지).
- 조정자 판단(지적하지 않음): 남은 시험 실패 7건은 702와 함께 풀린다 · 완전히 지우기에 [실행 취소] 없음 · 기본 키 전환은 014 때 따로.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3011-, 파일:줄 · 문제 · 근거 · 제안. 12줄 이내.
