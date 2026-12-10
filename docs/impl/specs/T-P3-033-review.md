역할: reviewer
먼저 읽기: 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-033.md, 완료 보고 같은 폴더 T-P3-033-report.md, 결정 같은 폴더 D-105-p3-033-erd-audit.md, 목업 docs/ux/mockups/model.html + assets/app.js(ERD 내보내기), 동작 목록 docs/impl/trace/behaviors/model.json의 BH-model-042 · 046 ~ 052
작업: T-P3-033 모델 화면 ERD 이미지 내보내기 + 감사 사건 리뷰 — `git diff origin/main...HEAD`. worktree t-p3-033.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- **권한 · 감사**: model.erd_export가 out.export + 영역 열람 · 담당 범위를 서버에서 다시 보는지, 가드가 바뀌어 기존 model.discard_leave나 다른 역할에게 새로 열린 길이 없는지, 감사 본문에 화면이 마음대로 넣을 수 있는 값이 없는지. 감사가 실패하면 파일이 저장되지 않는지.
- **그림 만들기**: SVG에 이름 · 설명이 안전하게 넣어지는지(스크립트 주입), 큰 모델에서 캔버스 크기 한도 · 메모리, Blob URL 정리, 한글 PDF.
- 공식 산출물 경로: 만들기 → 완료 대기 → 내려받기에서 화면을 떠나거나 영역을 바꿀 때 옛 응답이 새 화면에 적용되는지.
- 메뉴 열고 닫기 · 막음 이유 문구가 목업과 같은지.
- fixme를 푼 8건의 단언이 낮아지지 않았는지, 추적 태그가 실제 단언과 맞는지.
- 조정자 판단(지적하지 않음): 머리 단추는 숨긴 채 ⋯ 메뉴로만 연다 · 화면 그림에 개인정보 사유 창 없음(목업대로, followup) · 통합 보기 공식 산출물은 논리 ERD.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3033-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내.
