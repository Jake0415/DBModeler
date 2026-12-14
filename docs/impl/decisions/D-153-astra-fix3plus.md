# D-153 수정 3 ~ 5 구현 모델을 Codex Astra로

- 날짜: 2026-12-14 · 결정: 사용자 지시("opus high로 수정하는것을 아스트라 6.3에서 수정하도록") + 조정자(모델 id 대체)
- 바뀐 것: 수정 3 · 4 · 5 회차의 구현 작업자를 Claude Opus 5.5 · high → Codex Astra · high. 처음 · 수정 1 · 2(Opus medium)와 리뷰(Sol medium/high)는 그대로.
- 실행: `orca orchestration worker-start --run <run> --task <T> --worktree path:<wt> --agent codex --model gpt-6.3-astra --effort high`.
- 확인한 것: `codex exec -m gpt-6.3-astra` → "The 'gpt-6.3-astra' model is not supported when using Codex with a ChatGPT account."(codex-cli 0.177.0, 모델 목록 캐시에도 없음). `gpt-6.2-astra`는 응답(pong).
- 조정자 결정: 6.3을 쓸 수 있을 때까지 `gpt-6.2-astra` · high로 대신한다. 6.3을 쓰려면 사람이 Codex CLI를 업데이트(0.177.4 안내 중 — 조정자는 업데이트 안내를 받아들이지 않는다)하거나 로그인 방식을 바꿔야 한다. 쓸 수 있게 되면 ping 확인 뒤 6.3으로 바꾼다.
- Codex 작업자 주의: 샌드박스에서 orca worker_done이 막히면(EPERM) 대화에 '수정 n 완료 — 커밋 <해시>' 보고를 남기게 하고 조정자가 터미널을 읽어 확인한다.
- 되돌리기: CLAUDE.md 모델 표와 계획 §3.2의 2026-12-14 줄을 지우면 Opus · high로 돌아간다.
- 첫 적용: T-P4-204 수정 4(재리뷰 3 TP4204-R301).
