# 검증 지시 — 반복 작업 흐름 수정 1회차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검증만 한다. 모든 글은 한국어.
- 앞 리뷰: docs/ux/review/work-cycle/review1-codex.md(WR-01 ~ WR-21), review1-ux.md(UX-01 ~ UX-21). 이번 수정 대상 = 치명 · 높음 WR-01 ~ WR-17 + UX-01 · UX-02 · UX-03 · UX-04. 중간 · 낮음(WR-18 ~ 21, 나머지 UX)은 후속 목록(docs/impl/followups.md F-025 ~ F-029)으로 넘김 — 다시 지적하지 말 것.
- 기준: 01-plan.md(원칙 · 결정 W-1 ~ W-10), 계약 02-contract.md(이번 회차에 함수 추가: confirmedDiff · staleFields · modelWriteWhy · importTag · checkpointPick · purgeExpiredAreas · relFkCols 등).
- 변경: `git diff`(작업 트리). 목업 서버 http://localhost:5178 (?as=kim|park|lee|hyun|choi &audit=1).

할 일:
1. 위 지적 각각 해결 / 부분 / 미해결 판정 + 근거(파일:줄, 가능하면 메모리 재현).
2. 이번 수정이 새로 만든 결함(특히 동료 편집을 덮음 · 지운 항목 정합성 · 관계 r.del 혼동 · id 재사용 · 권한/잠금 우회 · 이스케이프 · 다른 화면 회귀). 치명 · 높음 위주.
출력: ① 기존 지적 판정 표 ② 새 발견 표(ID WR2-nn · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법) ③ 마지막 줄 요약(해결 n · 부분 n · 미해결 n / 새 치명 n · 높음 n · 중간 n · 낮음 n).
