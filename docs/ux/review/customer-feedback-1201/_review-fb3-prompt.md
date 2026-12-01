# 리뷰 지시 — FB-3 작성 상태 1차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.

- 기준: 계약 [08-fb3-contract.md](08-fb3-contract.md), 플랜 [01-plan.md](01-plan.md) §A1-3 · §7.2 FB-3, 권한 `docs/ux/15-rbac.md`, 디자인 `docs/ux/01-design-guide.md`.
- 변경(커밋 전 작업 트리 `git diff HEAD`에서 FB-3 부분만): `docs/ux/mockups/assets/app.js`의 `WORK_NAME` · `workState` · `workLabel` · `workSet` · `workTouch`, `model.html`(`#work-done` · `guard(opt)` · `workAsk` · `drawWorkBar` · saveData의 `workTouch` · `cf-go`), `system.html`(상태 열 · `#ws-f` 필터), `docs/impl/trace/behaviors/model.json`(528 ~ 535) · `system.json`(076 · 077). 같은 트리의 FB-5(사전 상태 이름) 변경은 범위 밖.
- 목업 서버 http://localhost:5178 — `model.html?area=rq&as=kim`(모델러), `as=hyun`(조회), `model.html?area=risk&as=kim`(결재 중), `system.html?system=RQMS&as=kim`, `&ws=review`. 데이터: localStorage `dbm-model`(영역 기록 `work`).

## 볼 것
1. 계약과 구현이 같은지(값 정의 · 버전별 기록 · 자동 작업 완료 · 한 배지 이름 · 감사 · 알림 대상).
2. 상태가 틀리게 보이는 경로: 새 버전 시작 뒤 이전 버전 기록, 회수 · 반려 뒤, 다른 탭에서 바뀐 상태, 지운 엔터티만 있는 버전, 가져오기로 만든 영역, 영역 이동 · 복사.
3. `guard(opt)` 변경 회귀: 기존 편집 경로가 막히거나 확인 창이 두 번 뜨는 곳, 편집이 아닌데 확인을 묻는 곳(확정 신청 · 회수 · 내보내기 · 비교 · 보기 등), 확인 뒤 상태가 바뀌어 있는 경우(실행 시점 재검사).
4. 권한: 조회 전용 · 담당 시스템 밖 · 임시 비밀번호 · 업무 담당자 · 결재 중에 버튼 노출, 실행 직전 재판정.
5. 화면 · 문구: 배지 색 · 툴팁, 시스템 홈 필터 · 빈 결과, 한국어 조사.
6. 동작 목록(BH) 문구가 화면과 같은지.

## 출력
표(ID `F3-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n). 치명 = 데이터가 깨지거나 권한이 뚫림, 높음 = 계약과 다르거나 틀린 상태가 보이거나 주요 흐름이 막힘, 중간 · 낮음 = 개선.
