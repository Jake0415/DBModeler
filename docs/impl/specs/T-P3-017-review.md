역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-017.md, 결정 D-091(단언 약화 금지) · D-092 덧붙임 7 ③(ModelObjTree.tsx 한 곳 허용), followups의 F-475 · 478 · 600 · 622 · 654 · 669 · 670 · 688 · 709 · 722 · 727 · 733 · 759 · 763 · 764 · 765 · 770 · 785 · 787
작업: T-P3-017 리뷰 — 브랜치 Jake0415/t-p3-017(끝 커밋 53a3ea5a). 볼 범위: `git diff main...Jake0415/t-p3-017`. worktree t-p3-017. 목업 docs/ux/mockups/model.html · assets/app.js · 동작 목록.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **F별 고침이 목업과 같은지**: 배너 순서(F-600 BAN_ORDER — app.js 2637), 진행 띠 잠금(F-669 — review 흐리게 + ‘확정 결재 중’, confirmed 띠 없음), check=1 소비(F-670), 연결 신청 상세 404 · 403이면 ‘—’ 존재 노출 금지(F-688 ①), 트리 openPanel이 검증 · 신청 패널 닫기(F-763), 폐기 용어 제안 제외(F-475), 같은 값 재확정은 반영 수 제외(F-478), AttrTab 최신 판정으로 표준 잠금(F-759).
- **경합 · 계정 전환**: ModelPage 같은 사용자 · 같은 영역이면 다시 읽기 동안 편집기 유지(F-722 — 다른 사용자면 유지하지 않는지), putWork identity epoch · closed 확인(F-733 — 계정이 바뀐 뒤 앞 계정 결과가 화면 · 캐시에 남지 않는지), 판정 조회 3초 몰아 읽기 · signal 취소(F-688 ② — 머리 막음 수가 늦게 갱신되는 것이 차단 판정을 늦춰 잘못된 진행을 허용하지 않는지).
- **409 문구(F-622)**: detail.reason별 분기 — 서버 문구를 그대로 보일 때 내부 정보 노출이 없는지. 새 문구 4개(F-622 2 · F-765 ‘이상’ · F-787)는 UX 확인 대상 — 문구 자체는 지적하지 말고 목업 근거 없는 분기만 표시.
- **범위**: apps/web/src/shell/ModelObjTree.tsx 변경이 80 ~ 82 · 244줄 한 곳(조정자 허용)인지. history/apiCheckpointPort.ts는 T-P3-003(행위자 헤더 FE)과 겹침 — 이 작업 변경이 헤더 붙이기 · 오류 처리와 충돌하지 않는지 한 줄.
- **권한**: 숨김 · 흐리게+이유 · 403 처리 변경 없음(권한표 변경 없음)을 확인.
- **시험**: 기대값을 바꾼 시험(EntityNode 제안 3 → 2 등)이 단언을 약하게 하지 않았는지(D-091), RED 증거가 실제 결함을 잡는지. E2E 3 파일(model-g6b06 · ddl-ms-g6b15 · req-g6b16-b) 새 단언 [F-785] 등이 대기 시간 늘리기로 가린 것이 아닌지. F-709 ⑤ 측정(300 엔터티 약 740ms)을 P6로 넘기는 것이 맞는지 한 줄 의견.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3017-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
