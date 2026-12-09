역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix1.md(조정자 판정 표 — 01 ~ 03 고침, 04는 F-716(서버 몫, 막는 실패 아님), 05 · 06 넘김)
작업: T-P2-G6F12c 재리뷰 1 — 수정 커밋 `877b23e9`만 본다(`git show 877b23e9` — apps/web/src/pages/model/ModelPage.tsx · workRules.ts · test/model-work.test.ts). worktree t-p2-g6f12c.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 03이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내). 04 · 05 · 06은 다시 적지 않는다.
## 중점
- **01**: 확인 창을 열 때의 모델 리비전(공동 편집 문서 상태 벡터 `docRevOf`)과 [확인] 때 값을 비교해, 속성 · 관계만 바뀐 경우에도 PUT을 보내지 않는지. 상태 벡터가 **내 편집 없이도** 바뀌는 길(다른 사람 접속 · 인식 정보 · 배치만 바뀜)이 있어 확인이 끝나지 않는 일이 생기는지(작업자는 배치 변경도 다시 확인으로 봄 — 목업 myRev와 같은지).
- **02**: 포커스 복귀 · 보이게 될 때 영역 조회 무효화 → 서버 작성 상태로 맞춤, 화면이 더 새 rev를 갖고 있으면 덮지 않음, 진행 중 확인은 하나만. 확인 진행 중 편집을 막는 동안 **편집이 사라지는 길**(막힌 편집을 버리고 안내만 — 사용자가 다시 해야 함 — 목업 workAsk와 맞는지), 확인 요청이 실패(403 · 네트워크)하면 편집이 영구히 막히는 길(회귀 — 있으면 높음).
- **03**: 실제 세션 잠금(`state.lock`)이 버튼 판정에 들어가 stale-tab · revoked · next · area-gone에서 #work-done이 없는지, 잠금이 풀리면 다시 나오는지.
- **회귀**: 끌기 · 미리보기 · 문맥 캐시 · 편집 시작 확인(작업 완료 상태에서 첫 편집)의 기존 시험이 그대로인지(model- 시험 834 통과 보고), 포커스마다 요청이 늘어나는 비용.
- 조정자가 아는 것(지적하지 않음): 목업에 없는 안내 문구 하나(‘작성 상태를 확인했습니다 — 하려던 편집을 다시 하세요’) — followups로 · E2E 미실행.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F12C-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
