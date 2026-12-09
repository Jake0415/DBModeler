역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix2.md(조정자 판정 표 — R1-01 ~ 04 고침)
작업: T-P2-G6F12c 재리뷰 2 — 수정 커밋 `79267ef8`만 본다(`git show 79267ef8` — apps/web/src/pages/model/ModelPage.tsx · workRules.ts · test/model-work.test.ts). worktree t-p2-g6f12c.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R1-01 ~ R1-04가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
## 중점
- **R1-01**: 문서 변경 횟수(docRev — Y update 이벤트마다 +1)가 내 편집 · 남의 편집 · 삭제를 모두 세는지, 창 열 때 값과 [확인] 때 값을 비교해 다르면 PUT을 보내지 않는지. 편집이 없는데 값이 오르는 길(인식 정보 · 첫 동기화 · 다시 연결)이 있어 확인이 끝나지 않는지.
- **R1-02**: 작성 상태 반영이 한 함수(applyWork)로 모였는지, 더 오래된 rev · 다른 버전 응답을 버리는지, 같은 rev(서버가 rev를 올리지 않는 상태 변경)가 버려져 화면이 낡는 길이 있는지.
- **R1-03**: 확인 중 편집이 보류되고 ‘작업 중’이면 적용 · ‘작업 완료’면 workAsk → 편집 시작이면 적용 · 취소면 버림인지(목업 model.html workAsk와 맞는지). 보류한 편집이 확인이 끝난 뒤의 문서에 적용될 때 그 사이 바뀐 대상(지워진 엔터티 등)에서 오류가 나는지. 작업자가 범위 밖으로 둔 것(다른 파일의 guard() 호출은 확인 중 막힘)은 알고 있음 — 회귀인지(수정 1 전에는 확인 중 막힘 자체가 없었는지)만 판단.
- **R1-04**: 배경 재확인이 페이지 쿼리를 무효화하지 않고 따로 읽어 실패를 삼키는지, 실패 뒤 보류 편집이 지금 알던 상태로 처리되는지, 성공 때 setQueryData가 더 새 rev를 덮지 않는지.
- **회귀**: 끌기 · 미리보기 · 문맥 캐시 · 편집 시작 확인 기존 시험(model- 시험 840 통과 보고).
- 조정자가 아는 것(지적하지 않음): E2E 미실행 · 04 · 05 · 06(F-716 · F-733).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F12C-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
