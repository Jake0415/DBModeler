역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-FB1.md, followups F-614 · F-620 · F-634 · F-640 · F-641 · F-643 · F-645 · F-646 행
작업: T-P2-FB1 리뷰 — 범위 `8841611...03be7ec`(worktree t-p2-fb1, 브랜치 Jake0415/t-p2-fb1). FE 묶음: S-06 배지 · 띠 문구(confirmRules) · 표준 맞추기 띠 링크(FlowBand · StandardizePage) · 토스트 주소 검사 · 단추 토스트 12초(Toast) · 시스템 ERD 쿼리 보존(ModelPage AreaPicker) · 사전 이력 포커스(useLayoutEffect) + 불안정 시험 3.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업 일치: model.html 2831 · 2842 · app.js 711 workLabel · 118 josa · 1878 띠 링크 · 3728 ~ 3735 · 3929 토스트 · 2686 · 3372 시스템 ERD.
- 토스트 주소 검사(appPath): 우회 가능 꼴(인코딩 · 역슬래시 · 제어 문자 · 다른 출처)이 남는지. 12초 · [닫기] · 초점/포인터 멈춤이 sticky · danger · 기존 실행 취소 토스트를 깨지 않는지.
- AreaPicker 쿼리 보존이 다른 쿼리(snap · ver 등)를 잘못 끌고 가 권한 · 열람 판정을 우회하지 않는지.
- 결재 단계 이름 배지가 볼 수 없는 사람에게 단계 정보를 새지 않는지(열람 판정).
- 불안정 시험 고침이 단언을 약하게 만들지 않았는지(통과만 하는 시험).
- 조정자 결정(지적하지 않음): F-614 ①(#ban-view 띠)은 목업대로 안 고침 · F-634 제품 1줄(useLayoutEffect) 수용 · ‘v1는’은 목업 josa 출력 그대로.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPFB1-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
