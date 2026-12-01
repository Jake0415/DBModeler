# 리뷰 지시 — FB-4 용어 삭제 · 연결 끊김 1차 (읽기 전용)
너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.
- 기준: 계약 [09-fb4-contract.md](09-fb4-contract.md), 플랜 [01-plan.md](01-plan.md) §A2-2 · §7.2 FB-4, `docs/spec/da-feature-spec/30-metadata-design.md` MD-17 · MD-24 · MD-51, 권한 `docs/ux/15-rbac.md`.
- 변경(작업 트리 `git diff HEAD`의 FB-4 부분): `assets/app.js`(goneTerms · termGone · dictDeps · termImpact · delBlock · compOf · stdJudge · modelCheck · checkItem 삭제 규칙 · saveDict), `dictionary.html`(삭제 담기 · 바구니 배지 · 신청 막힘 · 영구 삭제 · termImpactHtml), `approvals.html`(결재 중 모델 경고 · 사전 영향 경고), `standardize.html`(T-GONE), `model.html`(GONE0 · 속성 배지 · 상세 · updateComp), behaviors(dictionary 075 · 076 · 097 · 102 · 178 · 189 · 216 ~ 218, approvals 173 · 174, standardize 068, model 536 · 537). FB-3 · FB-5 변경은 범위 밖.
- 목업 서버 http://localhost:5178 — `dictionary.html?as=kim&q=산출물ID`(모델에서 쓰는 용어), `as=lee`(DA · 영구 삭제), `standardize.html?area=rq&as=kim`, `model.html?area=rq&as=kim`, `approvals.html?as=lee`. 시험: 사전 항목의 `st`를 ‘삭제 보관’으로 바꿔 판정을 본다(localStorage `dbm-dict`).

## 볼 것
1. 삭제 규칙(단어 · 도메인 · 용어 · 코드)이 신청 검사 · 버튼 · 바구니 · 영구 삭제에서 같은지, 우회 경로(엑셀 일괄 · dict-grid · 공통표준 · 직접 신청).
2. 연결 끊김 판정이 모든 집계(준수율 · 미준수 · 표준 맞추기 · 모델 검증 · 홈 · 시스템 홈 · 산출물 · 결재 재검사)에서 같은지. 같은 이름 용어가 다시 생기거나 되살아날 때, 영구 삭제 뒤.
3. 확정본 · 제출 사본 불변, 결재 중 문서 경고, 작업본을 실제로 고치는 경로가 없는지.
4. 영향 계산(작업본 · 결재 중 · 확정본)의 정확성 · 성능.
5. 화면 문구 · 한국어 조사, BH 문구와 화면 일치.

## 출력
표(ID `F4-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약. 치명 = 잘못된 판정 · 데이터 손상 · 권한 뚫림, 높음 = 계약과 다르거나 주요 흐름 막힘, 중간 · 낮음 = 개선.
