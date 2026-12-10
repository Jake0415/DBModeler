역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-201.md, docs/arch/01-backend-architecture-v1.md §13(사전 · 후보 · 공표), docs/arch/05-api-contract.md §4-5, 동작 목록 docs/impl/trace/behaviors의 candidates · dict-history · dictionary
작업: T-P3-201 리뷰 1 — worktree t-p3-201, `git diff bd140872..5faacb7a`(생성물 · meta snapshot 제외)
모델 · effort: gpt-6.2-sol · medium

## 볼 것
- 마이그레이션 0029: 트리거(공표 고정 · 영구 삭제 id 재사용 막기 · 판정 세대 0013 트리거 나누기)가 기존 흐름(사전 반영 · 되돌리기 · 엑셀 일괄 · 시드 · 가져오기)을 막거나 세대를 빠뜨리지 않는지. app 역할 권한(GRANT) · SECURITY DEFINER search_path · 동시성(공표 번호 빈틈 · 잠금 순서).
- 영구 삭제: 참조가 남은 항목을 지우는 길이 없는지(단어 · 도메인 · 코드 · 용어, 연결 끊김 FB-4 · 011), 감사.
- 후보 큐: 상태 계산(candState)이 신청 회수 · 반려 · 승인 · 다시 열기에서 맞는지, 열람 범위 밖 정보 노출, 권한 x-perm이 PERMS와 맞는지.
- 재진단: 옛 세대 결과가 새 결과를 덮지 못하는지.
- 조각 2개: 202 · 203 · 204가 구현할 수 있을 만큼 응답 칸 · 오류 코드 · 쪽 나눔이 정해졌는지.
- 조정자 판단(지적하지 않음): ‘보류’ 상태 없음(목업 칩 5개) · 범위 밖 발생 위치의 엔터티 · 속성 이름 노출(BH-candidates-019 목업 그대로) · 차수 1부터 · allocOrgIds는 202가 고침.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3201-, 파일:줄 · 문제 · 근거 · 제안. 14줄 이내.
