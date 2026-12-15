# D-166 — 재리뷰 3회차부터 리뷰 모델을 Codex Astra 6.3으로

- 날짜: 2026-12-15 · 결정: **사용자 지시** · 상태: 적용

## 지시
"3회차 리뷰부터 아스트라 6.3을 실행해서 빠른 결정을 내려서 해결하도록 해줘" (103 수정 5가 끝난 직후).

## 결정
- 리뷰 · 재리뷰 1 · 2: GPT-6.2 Sol · medium(그대로).
- **재리뷰 3회차부터: Codex Astra 6.3**(`gpt-6.3-astra`) · high. 이전 규칙 'Sol · high'를 대신한다.
- 수정 3 ~ 5 구현도 Astra(D-153). 2026-12-15 확인(`codex exec -m gpt-6.3-astra` → 응답, CLI 0.177.4)에 따라 6.2 대신 6.3을 쓴다. 6.3이 다시 거부되면 `gpt-6.2-astra`로 대신한다.

## 적용
- `docs/impl/tools/rv.sh`: 환경 변수 `RV_MODEL`(기본 `gpt-6.2-sol`). 재리뷰 3+는 `RV_MODEL=gpt-6.3-astra bash docs/impl/tools/rv.sh <wt> "역할: reviewer" <spec> high <tag>`.
- CLAUDE.md 모델 표 · `00-orchestration-plan.md` §모델 갱신.
- 103 남은 높음 2건(D-165)은 T-P5-103b로 빠르게 해결: 구현 Astra 6.3 high, 리뷰 Astra 6.3 high.

## 되돌리기
rv.sh 호출에서 `RV_MODEL`을 빼면 Sol로 돌아간다.
