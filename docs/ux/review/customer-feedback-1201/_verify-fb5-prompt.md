# 재확인 지시 — FB-5 2차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 1차 결과 [review-fb5-codex.md](review-fb5-codex.md)와 계약 [07-fb5-contract.md](07-fb5-contract.md) §6(1회차 수정)을 읽고, 작업 트리 `git diff HEAD`(FB-5 부분: mockups의 dictionary · approvals · domain-groups · std-common · excel-import · uploads · dict-grid · dict-history · assets/app.js의 usageOf · ST_LABEL · 검사 문구, behaviors JSON)에서 각 지적이 고쳐졌는지 확인한다. 같은 트리의 FB-3(작성 상태 — workState 등)은 범위 밖.
- 고친 것 때문에 새로 생긴 문제(특히 usageOf 시드 제거로 바뀐 삭제 · 영구 삭제 · 공통표준 영향 판정, 코드값 표기)도 본다.
- 출력: 표(ID 1차 그대로 또는 새 `F5-Nnn` · 심각도 · 판정(고침/남음/새로) · 파일:줄 · 내용 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n).
