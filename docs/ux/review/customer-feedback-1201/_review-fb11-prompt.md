# 리뷰 지시 — FB-11 이름 · 부서 수정 요청 1차 (읽기 전용)
너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 기준: 계약 [10-fb11-contract.md](10-fb11-contract.md), 플랜 [01-plan.md](01-plan.md) §U1 · §7.2 FB-11, 권한 `docs/ux/15-rbac.md`(users), 디자인 `docs/ux/01-design-guide.md`.
- 변경(작업 트리 `git diff HEAD`의 FB-11 부분): `assets/app.js`(profReqOf · profReqText), `mypage.html`(#pr-open · #mo-profreq · drawPR), `settings.html`(#pr-ban · #pr-ok · #pr-deny 처리), `home.html`(Admin 카드), behaviors mypage 074 ~ 076 · settings 156 ~ 158 · home 053. 서버 http://localhost:5178 — `mypage.html?as=park`, `settings.html?as=lee&user=park`, `home.html?as=lee`.
- 볼 것: 권한(본인 요청 · Admin 처리 · 자기 승인 금지 · 실행 직전 재판정), 동시성(요청 뒤 값 변경 · 취소 · 두 Admin), 입력 검증 · 이스케이프, 감사 · 알림, 화면 문구 · 조사, BH와 화면 일치.
- 출력: 표(ID `F11-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약.
