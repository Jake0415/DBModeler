역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-112.md, docs/arch/01-backend-architecture-v1.md §13(결재 잠금)
작업: T-P3-112 리뷰 1 — worktree t-p3-112, `git diff 84b2e68d..086db58f`
모델 · effort: gpt-6.2-sol · medium

## 볼 것
- 권고 잠금 버킷(lock-buckets.ts): 신청 · 승인 반영 · 회수 · 대리 · 영향 계산 등 **같은 대상을 다루는 모든 경로가 같은 버킷 · 같은 순서**로 잡는지(한 곳만 옛 키를 쓰면 상호 배제가 깨진다), 교착, 배포 중 섞임.
- checkCtxNarrower(rules dict-check.ts): 좁힌 사전 · 묶음으로 판정한 결과가 **원래 checkItem과 항상 같은지** — 빠뜨린 참조(이음동의어 · 금칙어 · 약어 중복 · 형식단어 · 도메인 · 코드 · 단어 분해 · 묶음 안 중복 · 상위 문서 · 이름 변경)가 없는지. 결과가 달라지면 막아야 할 신청이 통과한다.
- 시험이 두 결과의 같음을 충분히 여러 종류로 확인하는지.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3112-, 파일:줄 · 문제 · 근거 · 제안. 12줄 이내.
