역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-007.md, 결정 D-091 · D-073, docs/arch/01-backend-architecture-v1.md §13, followups F 행(지시서 목록)
작업: T-P3-007 리뷰 — 브랜치 Jake0415/t-p3-007(끝 커밋 de0ff219). 볼 범위: `git diff main...Jake0415/t-p3-007`. worktree t-p3-007. 계약 L3.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **마이그레이션 0022**: 칸 · 제약 추가만인지(데이터 지움 · 기존 행 깨짐 없음 — 기존 행 기본값 common이 제약을 통과하는지), drizzle snapshot · journal 일관성.
- **신청 ↔ 반영 일치**: checkItem · dictAfterProblems · finalDictScope가 다섯 종류 모두 같은 함수로 판정하는지, apps apply.sql FIELDS를 옮긴 DICT_AFTER_FIELDS가 원본과 같은지(빠진 칸 · 다른 타입).
- **계약 조각**: 새 칸이 모두 선택 칸 · 기존 칸 이름/타입 변경 없음인지. history를 열린 object → DictHistoryEntry로 바꾼 것이 서버가 지금 내보내는 모양과 같은지(기존 클라이언트 깨짐 없음). usageSplit · decomp · enactRound 정의가 목업(dictionary.html 502 · app.js 689 termImpact · 1100 EDIT_FIELDS)과 맞는지.
- **검색 규칙**: parseSearchConditions의 각 칸(st · dg · fscope · fcha · since · flen · fdom · disc · sort) 검증 · 거절 규칙, 공백 정규화 SPACE_CLASS가 목업 JS \s와 같은지.
- **행위자(보안)**: F-839 fetch 병합 헤더에서 행위자 값이 대상 쓰기에만 남는지(GET · HEAD · 로그인 · 로그아웃 · 공용 headers 주입 우회 없음), F-840 judgeActor 배열 · 쉼표 결합형 거절, F-838 C14 409 직접 확인.
- 옛 계약 시험 3곳 변경(dict-search match 빈 값 · dict-fragment 매개변수 · g6f15 적용 범위)이 결정에 근거한 것인지(단언 약화 아님).
- 알려진 것: apps/api 계약 사본 대조 시험 4건 실패는 T-P3-008에서 사본을 맞춤(조정자가 007 · 008을 함께 병합) — 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3007-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
