역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-105.md, 계약 packages/api-client/contract/fragments/dict-batch.openapi.json, docs/ux/07-dict-excel-roundtrip.md, 목업 docs/ux/mockups/excel-import.html(5단계) + assets/app.js, 동작 목록 docs/impl/trace/behaviors/excel-import.json(BH-excel-import-041 ~ 110), docs/ux/01-design-guide.md
작업: T-P3-105 리뷰 — git diff d3e522d5..856e4607(104 병합 뒤 이 작업만). worktree t-p3-105. apps/web(엑셀 가져오기 5단계).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 가상화 표: 10만 행에서 DOM 행 수 · 스크롤 · 키보드 · 머리/앞 열 고정, 전 행을 메모리에 받는 방식(limit 1000 × 100쪽)의 위험(메모리 · 받는 중 상태 · 실패 · 중단).
- 셀 보정 · 되돌리기 · 자동 수정 · 찾아 바꾸기가 목업 동작 · 문구와 같은지, 서버 미리보기 판정을 거치는지, 저장 실패 · 경쟁 · 이어 받기 처리.
- 권한: 조회 전용 역할 숨김/흐리게 + 이유 · 403 안내(목업 · 104와 같게), contenteditable 입력의 안전(붙여 넣기 HTML · 스크립트).
- 104 코드 변경이 5단계 연결에 필요한 곳뿐인지(104 리뷰 통과 동작을 바꾸지 않았는지).
- 시험이 실제 실패를 잡는지(태그만 있고 단언이 약한 BH가 없는지).
- 조정자 판단(지적하지 않음): 못 덮은 BH-052 · 087 · 088(계약에 범위 밖 정보 · itemId · dupOf 없음)과 수정 제안 칸 없음은 followup(계약 보강). BH-071 · 075 ~ 078은 서버(103) 몫 · E2E. 목업과 다른 점(서버 파일 내려받기 · 버전 표기 · 영향 수 빠짐)은 계약에 자료가 없어서. typecheck 67건 · 기본 설정 vitest 3 실패는 main 옛 dist 환경 문제. 브라우저 확인 · E2E는 103 병합 뒤.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3105-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
