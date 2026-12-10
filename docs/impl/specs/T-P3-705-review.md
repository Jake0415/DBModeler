역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-705.md, docs/ux/01-design-guide.md, docs/ux/15-rbac.md, 결정 D-091(단언 약화 금지) · D-056(계정 바뀜) · D-092 덧붙임 4(행위자), followups F-652 · F-653 · F-675
작업: T-P3-705 리뷰 — 브랜치 Jake0415/t-p3-705(끝 커밋 67a4f0f1). 볼 범위: `git diff main...Jake0415/t-p3-705`. worktree t-p3-705. 목업 · docs/ux/behaviors/_shell.json.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **보안 · 세션**: `session/actor.ts`에서 fetch를 감싸 상태 쓰기 알림을 붙였다 — 모든 API 쓰기에 영향. 행위자 헤더 · 멱등 키 · 에러 처리 · 재시도가 바뀌지 않는지, 다른 탭 알림(crossTab)이 계정 바뀜(D-056) · 행위자 가드와 어긋나지 않는지. F-652 safeReturnTo 재사용(열린 주소 이동 막음)이 빈틈 없는지.
- **권한**: 사용자 메뉴 · 결재함 숫자 · 화면 안내의 숨김 · 흐리게가 PERMS 판정으로만 되는지(역할 이름 비교 금지).
- 행 분류(구현됨 · 고침 · fixme 10건과 이유)가 _shell.json · 목업과 맞는지. 배정 해석(012 P6 · 021 ~ 026 → 708 · 030 ~ 038 → 703 제외, 008 ~ 010 포함)이 requirements.json과 맞는지. 이미 구현됨으로 분류한 행의 시험이 실제 사양을 단언하는지.
- F-653 타이머 · F-675 저장 키(결재함 apprRules.ts 331은 018 파일이라 남김 — 맞는 분류인지).
- 공용 컴포넌트(Toast · Tabs · DropMenu) 변경이 다른 화면을 깨지 않는지, 여러 화면에 붙인 화면 안내 · 사전 탭 줄이 목업과 같은지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3705-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
