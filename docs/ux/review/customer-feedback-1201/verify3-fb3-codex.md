| ID | 심각도 | 판정 | 파일:줄 | 내용 | 고칠 방법 |
|---|---|---|---|---|---|
| F3-06 | 높음 | 고침 | [assets/app.js:714](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:714) · [model.html:339](/D:/project/DBModeler/docs/ux/mockups/model.html:339) | 확인 창을 연 뒤 다른 탭에서 `작업 완료 → 작업 중`으로 바꾸면 작성 상태가 원래 값으로 돌아와도 `rev`가 달라 완료 표시를 중단한다. 계약 §8. | — |
| F3-N002 | 높음 | 남음 | [model.html:407](/D:/project/DBModeler/docs/ux/mockups/model.html:407) · [model.html:409](/D:/project/DBModeler/docs/ux/mockups/model.html:409) | 작성 상태 저장에 실패하면 편집 저장을 막는다. 반대로 상태를 `작업 중`으로 돌린 뒤 편집 저장에 실패하면 상태 변경과 `작업 완료 풀기` 감사 기록이 남는다. 계약 §8은 두 변경이 함께 성공하거나 실패하도록 요구한다. | 작성 상태와 편집 내용을 하나의 저장 단위로 처리하고, 둘 다 저장된 뒤 감사 기록과 안내를 남긴다. |
| F3-N004 | 중간 | 후속 | [model.html:385](/D:/project/DBModeler/docs/ux/mockups/model.html:385) · [model.html:407](/D:/project/DBModeler/docs/ux/mockups/model.html:407) | 작성 상태 저장과 브라우저 보관이 모두 실패해도 토스트는 편집을 브라우저에 보관했다고 안내한다. 계약 §8. | `keepLocal` 결과에 따라 보관 여부를 표시하고, 보관에 실패하면 편집이 현재 화면에만 남았다고 안내한다. |
| 검증 범위 | — | — | — | 작업 트리 diff를 검토하고 Node에서 확인 창 재검사와 저장 실패 분기를 확인했다. 브라우저 E2E는 미실행이다. | — |
| **요약** | **치명 0 · 높음 1 · 중간 1 · 낮음 0** | | | | |