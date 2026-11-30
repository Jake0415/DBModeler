# 검증 지시 — 반복 작업 흐름 수정 2회차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검증만 한다. 모든 글은 한국어.
- 앞 검증: docs/ux/review/work-cycle/review2-codex.md(기존 지적 판정 + 새 WR2-01 ~ WR2-08), review2-ux.md(UX2-01 · UX2-02 높음). 이번 수정 대상 = review2-codex.md 에서 '부분'인 지적 전부 + WR2-01 ~ WR2-08 + UX-01 · UX-02 · UX-04 + UX2-01 · UX2-02. 중간 · 낮음은 docs/impl/followups.md F-025 ~ F-030으로 넘김 — 다시 지적하지 말 것.
- 기준: 01-plan.md, 계약 02-contract.md(이번 회차 추가: liveCan · purgeExpiredSystems · sysCodeReserved · sysDropRefs · dbm-sys-del · pushAudit 반환 · checkpointDiff need/dead/w/W: · checkpointApply guard · importPlan kind 'V' · docSetItem 제자리 되살림 등).
- 변경: `git diff`(작업 트리). 목업 서버 http://localhost:5178 (?as=kim|park|lee|hyun|choi &audit=1).

할 일:
1. 위 지적 각각 해결 / 부분 / 미해결 판정 + 근거(파일:줄, 가능하면 메모리 재현).
2. 이번 수정이 새로 만든 결함 — 치명 · 높음만(동료 편집을 덮음 · 데이터 유실 · 지운 항목 정합성 · id 재사용 · 권한/잠금 우회 · 이스케이프 · 회귀). 이미 넘긴 중간 · 낮음 수준은 적지 말 것.
출력: ① 기존 지적 판정 표 ② 새 발견 표(ID WR3-nn · 치명/높음 · 파일:줄 · 내용 · 재현 · 고칠 방법) ③ 마지막 줄 요약(해결 n · 부분 n · 미해결 n / 새 치명 n · 높음 n).
