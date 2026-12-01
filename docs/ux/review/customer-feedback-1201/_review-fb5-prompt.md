# 리뷰 지시 — FB-5 사전 상태 이름 1차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다(결과 파일 하나만 쓴다). 모든 글은 한국어.

- 기준: 계약 [07-fb5-contract.md](07-fb5-contract.md), 플랜 [01-plan.md](01-plan.md) §A2-1 · §7.2 FB-5, 디자인 `docs/ux/01-design-guide.md`.
- 변경: 커밋 9d66bbc(FB-5 1부) + 커밋하지 않은 작업 트리 `git diff HEAD` — `docs/ux/mockups/*.html` · `assets/app.js` · `docs/impl/trace/behaviors/*.json`.
- 목업 서버 http://localhost:5178 — `dictionary.html?as=kim`, `approvals.html?as=lee`, `domain-groups.html?as=lee`, `std-common.html?as=lee`, `excel-import.html?as=kim`, `uploads.html?as=kim`, `dict-history.html`.

## 볼 것
1. 생애 상태 · 신청 종류 ‘미사용’이 화면 어디에 아직 남았는지(코드값 사용 · 미사용은 범위 밖 — 남아야 맞음). 반대로 코드값 표기를 잘못 바꾼 곳.
2. 저장 값 · 필터 키 · URL 값 · 감사 기록이 바뀌어 기존 데이터 · 필터 · 이력 비교가 깨지는 곳.
3. ‘사용 여부’ 열 · ‘안 씀(모델에서)’ 필터가 usageOf 계산값과 상세 사용처 탭 · 삭제 막힘 숫자와 같은지.
4. 한국어 조사(로/으로 · 를/을 · 는/은 · 가/이) 오류, 문구 일관성.
5. 동작 목록(BH) 문구가 화면과 같은지, 새 행 214 · 215.

## 출력
`review-fb5-codex.md`에 표(ID `F5-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n). 치명 = 데이터 · 필터가 깨짐, 높음 = 계약과 다르거나 사용자에게 틀린 상태가 보임, 중간 · 낮음 = 개선.
