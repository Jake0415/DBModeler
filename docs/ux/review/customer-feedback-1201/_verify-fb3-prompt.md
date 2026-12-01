# 재확인 지시 — FB-3 2차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 1차 결과 [review-fb3-codex.md](review-fb3-codex.md)와 계약 [08-fb3-contract.md](08-fb3-contract.md) §6(1회차 수정)을 읽고, 작업 트리 `git diff HEAD`의 FB-3 부분(mockups `assets/app.js`의 workState · workLabel · workSet · workTouch · docDay · areaOwnerName/Id, `model.html`, `system.html`, behaviors model.json · system.json)에서 각 지적이 고쳐졌는지 확인한다. 같은 트리의 FB-5(사전 상태 이름 · usageOf)는 범위 밖.
- 고친 것 때문에 새로 생긴 문제(특히 guard · 드래그 · 메모 입력 경로, 옮기기, 결재 중 머리 배지)도 본다. 목업 서버 http://localhost:5178.
- 출력: 표(ID 1차 그대로 또는 새 `F3-Nnn` · 심각도 · 판정(고침/남음/새로) · 파일:줄 · 내용 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n).
