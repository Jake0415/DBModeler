# D-063 — 확정본 사본은 승인 완료 문서 id를 docId로 준다(model.view 범위)

- 날짜: 2026-12-08 · 결정: 조정자(위임 모드) · 사후 검토 대기
- 배경: T-P2-604f 결함 2 — tview(model.view, 결재 문서 열람 없음)가 승인된 확정본 `?snap=<완료 문서>`를 열 수 없다. `apps/api/src/model-versions/visible-doc.ts` `snapshotAccess`가 확정본이면 볼 수 있는 문서가 없을 때 `docId: null`을 줘서(TP2602-05 ‘볼 수 없는 문서 id를 내보내지 않는다’) 화면이 그 문서 id가 어느 확정 버전 사본인지 알 수 없다. BH-model-007: 승인된 확정본은 모델 조회 범위로 열린다.
- 선택지: ① 확정본(kind=confirmed)이면 그 사본을 승인한(step=done) 문서 id를 docId로 준다 · ② 사본 조회에 docId 질의 계약 추가 · ③ followups로 미룸.
- **결정: ①.** 확정본 자체가 model.view 범위로 공개이므로 그 확정을 만든 **완료 문서의 id만** 드러난다(문서 내용 · 결재선 · 의견은 여전히 approvalsGet 404 — D-061 존재 숨김 유지). 결재 중 · 반려 · 회수 사본의 docId 규칙은 그대로(볼 수 있을 때만). ②도 같은 정보를 드러내면서 계약만 늘린다.
- **쓰기 범위 예외**: 604f(FE) 작업자가 `apps/api/src/model-versions/visible-doc.ts`의 이 규칙 한 곳과 그 단위 · 통합 시험만 고친다(계약 · 생성물 변경 없음 — docId 칸은 이미 nullable string). 다른 BE 파일은 손대지 않는다.
- 보안 영향: 낮춤(완료 문서 id 노출) — 범위가 model.view로 확정본을 볼 수 있는 사람이고 id만이다. 되돌리기: snapshotAccess의 confirmed 분기를 `docId: null`로 되돌리면 되고, 화면은 docId 없을 때 ‘열 수 없음’으로 돌아간다.
