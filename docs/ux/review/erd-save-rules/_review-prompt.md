# 리뷰 지시 — ERD 저장 · 검사 · 이동 · 결재 규칙 반영 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 규칙 · 결정: docs/ux/review/erd-save-rules/01-check.md(규칙 1~4, 고칠 것 A~D, Q-S1~3 확정), 설계 docs/arch/01-backend-architecture-v1.md §13.1(쓰기 검증 · 클라이언트 복구 사본)
- 변경: `git diff`(커밋 안 된 작업 트리) — model.html · assets/app.js(recoverySave/List/Get/Del/Key/State/Purge, syncSig · syncDiff, modelCheck grp 'sync') · app.css · approvals.html · mypage.html · 02-flows §5.6.1 · 03 · 18 · behaviors.
- 목업 서버 http://localhost:5178 (?as=kim|park|lee|hyun|choi, 시연 스위치 ?failsave=1 · ?failrecover=1 · ?recover=1)

볼 것:
1. 규칙 1~4가 빠짐없이 · 정확히 반영됐는지: 오류가 있어도 저장, ‘마친 뒤’ 저장, 언제든 검사(메모리 편집본) · 오류 → 테이블 · 컬럼 이동, 이동 시 서버 저장/복구 사본 확인 · 보관 위치 안내 · 둘 다 실패 시 확인, 다시 열 때 비교 · 적용 · 버리기(서버본 바뀌면 비교 먼저, 잠김은 비교만), 신청 사본 고정 · 동기화 막음 · 승인 재검사(같은 사본 · 오늘 기준).
2. 데이터 정합성: 복구 사본 키(사용자별) · 기준 리비전 · 만료(30일 · 버전 확정) · 적용 시 덮어쓰기 · 관계 끝 누락, 저장 성공 시 사본 삭제, 동기화 기준(pb) 계산 · 물리 반영 · 실행 취소 · 제출 사본에 pb, 신청 check 묶음별 저장과 결재 탭 표시.
3. 이동 가로채기 누락 경로(트리 · 왼쪽 칸 · 메뉴 · 링크 · go · 뒤로 가기 · 탭 닫기), 무한 확인 · 이중 토스트.
4. 권한 · 보안: 남의 복구 사본 접근, 이스케이프, 잠긴 버전에 적용.
5. 문서 · behaviors와 목업 일치, 다른 화면 회귀.
출력: 발견 표(ID · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 고칠 방법), 마지막 줄 요약.
