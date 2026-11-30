# 검증 지시 — 반복 작업 흐름 수정 4회차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검증만 한다. 모든 글은 한국어.
- 앞 검증: docs/ux/review/work-cycle/review4-codex.md(기존 지적 판정 + 새 WR4-01 ~ WR4-04), review4-ux.md(UX4-01 · UX4-02 높음). 이번 수정 대상 = review4-codex.md 에서 부분인 지적 전부 + WR4-01 ~ WR4-04 + UX2-02 · UX4-01 · UX4-02. 중간 · 낮음은 docs/impl/followups.md F-025 ~ F-032으로 넘김 — 다시 지적하지 말 것.
- 기준: 01-plan.md, 계약 02-contract.md(이번 회차 추가: sysRefsUndo · sysRefsClean removed · sysPurge undone · dbm-purge-todo done/phase · checkpointDiff fkHold · checkpointPick 고정점 전파 · curSys 삭제 시스템 처리).
- 변경: `git diff`(작업 트리). 목업 서버 http://localhost:5178 (?as=kim|park|lee|hyun|choi &audit=1).

할 일:
1. 위 지적 각각 해결 / 부분 / 미해결 판정 + 근거(파일:줄, 가능하면 메모리 재현).
2. 이번 수정이 새로 만든 결함 — 치명 · 높음만(동료 편집을 덮음 · 데이터 유실 · 지운 항목 정합성 · id 재사용 · 권한/잠금 우회 · 이스케이프 · 회귀). 이미 넘긴 중간 · 낮음 수준은 적지 말 것.
출력: ① 기존 지적 판정 표 ② 새 발견 표(ID WR5-nn · 치명/높음 · 파일:줄 · 내용 · 재현 · 고칠 방법) ③ 마지막 줄 요약(해결 n · 부분 n · 미해결 n / 새 치명 n · 높음 n).
- 마지막 수정 회차가 1회 남았다. 실제 사용자 흐름에서 데이터를 잃거나 흐름을 끝낼 수 없는 것만 치명 · 높음으로 적고, 인위적인 저장소 쓰기 실패를 여러 겹 주입해야만 나오는 경우는 중간으로 적어라.
