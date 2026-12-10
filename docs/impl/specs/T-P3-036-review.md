역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-036.md, docs/ux/01-design-guide.md, followups의 해당 F 행(F-846 · 847 · 848 · 849 · 850 · 858 · 861 · 878 · 883 · 884 · 894 · 902 · 911)
작업: T-P3-036 리뷰 — 브랜치 Jake0415/t-p3-036(끝 커밋 92bf6006). 볼 범위: `git diff main...Jake0415/t-p3-036`(목업 · 동작 목록 · UX 문서). worktree t-p3-036.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- 각 F 행이 요구한 것만 고쳤는지, 목업 동작 · 동작 목록(BH) · UX 문서가 서로 맞는지, 변경 기록이 있는지.
- **F-858**(model.html 313 · 503): [확정 신청] 숨김이 model.submit 권한 판정으로만 되는지(역할 이름 비교 아님 — packages/rules PERMS · docs/ux/15-rbac.md 대조), 담당 밖 모델러 흐리게 + 이유 유지.
- **F-850**(app.js stdJudge · 새 코드 E-LINK · BH-standardize-069): 엔터티 행 판정이 F 행 의도와 맞는지, 시드 숫자가 크게 바뀐 것(조합 가능 9 · risk 2 · e_hr 11 등)이 의도된 범위인지 · 다른 화면(진행 띠 · 칩) 숫자와 모순이 없는지.
- F-846 syncUk(PK 집합 = FK 집합 일치일 때만 UK 생략) · F-883 · F-884 · F-894 판정 규칙.
- 목업 콘솔 오류 없음 · 깨진 상태 링크 없음(브라우저로 열어 확인 가능).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3036-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. 끝에 E2E 기대가 바뀌는 BH id 목록. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
