# 리뷰 지시 — FB-6 제정 차수 · 이전 판 보관 · 충돌 검토 1차 (읽기 전용)
너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 기준: 계약 [11-fb6-contract.md](11-fb6-contract.md), 플랜 [01-plan.md](01-plan.md) §A2-3 · §7.2 FB-6, `docs/spec/da-feature-spec/30-metadata-design.md` 공통표준 절.
- 변경(작업 트리 `git diff HEAD`의 FB-6 부분): `assets/app.js`(commonVerLabel · getCommonHist · 공통표준 반영 때 보관 · 제품 정보), `std-common.html`(머리 · newRound · nv-round · 적재 이력 · buildRows 충돌 ①~⑤ · 경고 배너 · cf-report CSV · SAMPLE 2행 추가), `dictionary.html`(fcha 필터 · 머리 배지), `home.html`, behaviors std-common 051 ~ 055 · dictionary 219 · 판 표기 바뀐 행. 서버 http://localhost:5178 — `std-common.html?as=lee&tab=new`([원본 올리기]), `&tab=hist`, `dictionary.html?fcha=8`.
- 볼 것: 차수 · 판 정합(입력 검증 · 반영 · 보관 · 되풀이 반영), 충돌 판정 정확성(오탐 · 누락 · 막음/경고 구분 · 고르기 막힘), CSV 안전, 필터 정확성, 문구 · 조사, BH와 화면 일치.
- 출력: 표(ID `F6-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약.
