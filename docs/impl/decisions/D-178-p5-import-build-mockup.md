# D-178 DDL 가져오기의 분류 · 속성 표준 상태 · 배치는 목업대로 가져올 때 정한다(BH-import-021)

- 날짜: 2026-12-16 · 결정: 조정자(위임 모드) · 사후 검토 대상 · 관련: D-176, D-177, T-P5-G6F2, T-P5-104, TP5405-03

## 상황
- D-177로 BH-import-021의 나머지를 화면 단언으로 바꿨다(T-P5-G6F2, e87a74de). 실행 결과 첫 단언부터 실패 — 가져온 엔터티의 분류 글자가 빈 값(e2e/behaviors/p5-104-import-ddl.spec.ts:680).
- 원인: packages/model-doc import-build addEntity가 문서에 cls · 위치 · 속성 표준 상태(s)를 쓰지 않는다. 화면 entityCls는 문서 cls만 보여 준다(TP5405-03 — 이름으로 추정하지 않음). 자동 배치 autoPos는 √n열.
- 목업(SoT) docs/ux/mockups/import.html: 155줄 `cls = _M → M · _D → A · _R → R · 그 밖 K`, 280 · 290줄 가져올 때 `c: cls(t.p)`, 253줄 attrOf `s: stdOf(c.n)`(사전 용어 표준 · 분해되면 조합 가능 · 아니면 미등록), 305 ~ 307줄 배치 = **FK 깊이별 줄**(깊이 L의 k번째: 논리 x = 60 + (k−1)·380, y = 60 + L·300(기존 엔터티가 있으면 그 아래 +40), 물리 px = 60 + (k−1)·400).
- behaviors 행 BH-import-021 문구 ‘3열 격자로 배치’는 목업 코드와 다르다(목업이 우선 — CLAUDE.md SoT).

## 결정
- **제품 결함으로 고친다**: 가져오기(서버 · 공동 편집 import-build)가 목업대로 cls · 속성 s · FK 깊이별 위치를 정해 문서에 쓴다 → T-P5-G6F6(공동 편집 · 공용 패키지 packages/model-doc — 지금 공용 패키지를 건드리는 다른 작업 없음).
- E2E 단언은 목업 배치(FK 깊이별 줄)로 맞춘다(G6F2의 ‘3개 한 줄 3열’ 단언은 시험 자료의 FK 깊이에 따라 목업 공식으로 다시 쓴다 — G6F6이 근거와 함께).
- behaviors 문구 ‘3열 격자’는 목업에 맞게 고칠 것(UX 범위) → followups.

## 되돌리기
- 목업이 바뀌면 import-build의 배치 공식만 바꾸면 된다(문서 칸은 기존 cls · x · y · px · py · s 그대로).
