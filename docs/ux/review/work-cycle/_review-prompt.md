# 리뷰 지시 — 반복 작업 흐름(가져오기 → 지우기 → 고치기 → 원복) 목업 반영 1차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 기준: docs/ux/review/work-cycle/01-plan.md(원칙 §2 · 플랜 §3 · 확정 결정 W-1 ~ W-10 §4), 공용 계약 02-contract.md, ERD 저장 규칙 남은 지적 docs/ux/review/erd-save-rules/review2-codex.md(N-01 ~ N-07 · 부분), 설계 docs/arch/01-backend-architecture-v1.md §5.4 · §13.1, docs/ux/02-flows.md §5.6.4, 26-erd-excel-import.md §8, 03-erd-editor.md §15.
- 변경: `git diff` + 새 파일 02-contract.md (커밋 안 된 작업 트리). 화면: model.html · assets/app.js · app.css · model.css · import-excel.html · import.html · standardize.html · term-wizard.html · system.html · settings.html · ddl.html · mypage.html · approvals.html.
- 목업 서버 http://localhost:5178 (?as=kim|park|lee|hyun|choi, &audit=1).

볼 것:
1. 플랜 P0 ~ P3와 결정 W-1 ~ W-9가 빠짐없이 · 정확히 반영됐는지(가져오기 묶음 취소 · 지운 항목 제자리 표시 · 다시 가져오기 원래 id · 작업본 시점 · 선택 되돌리기 · 영역/시스템 30일 보관 · W-7 [Admin에게 삭제 요청] · W-8 막힌 테이블만 빼고 가져오기 · 머리 줄 ‘신청 전 풀 것’).
2. **동료 편집 보호**: 복구 비교 · 표준 맞추기 · 용어 자동분석 · 가져오기 취소 · 시점 되돌리기가 그사이 다른 사람이 바꾼 값을 덮거나 지우는 경로가 남았는지. 문서 통째 교체가 남았는지.
3. **안정 id · 지움 표시 정합성**: 관계 r.del(ON DELETE 문자열)과 지움 표시(객체) 혼동, isDel 아닌 판정, 지운 항목이 검사 · 해시 · 스냅샷 · DDL · 물리 보기 · 개수 · 결재에 섞임, 되살린 뒤 관계 · FK 끊김, 다시 가져오기 후 옛 묶음 취소, id 충돌(영역 id 재사용 포함).
4. 권한 · 보안: R-17(숨김 · 흐리게 + 이유), 결재 중 · 확정본 잠금 우회, 남의 복구 사본, 이스케이프(저장형 XSS).
5. 다른 화면 · 기존 동작 회귀(실행 취소 · 복구 사본 · 동기화 · 신청 스냅샷 · 처음 표준화 흐름 · ERD 레일/미니맵).
6. 문서(설계 · 흐름 · 26 · 03 · 계약)와 목업이 서로 맞는지.
출력: 발견 표(ID WR-nn · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n).
