# T-P6-408 리뷰 기록

## 처음 구현(opus-5-5 medium — 817c8095 RED · dd0f10e0 GREEN · 5b833ed9 · eec014f7 · 1aea0dfc)
- 열기 · 안전망: readTarget · readVersion · readAreaState가 catalog.systems를 이어 영역 off · 시스템 off · 시스템 삭제를 조회 전용. saveBatch 시스템 → 영역 FOR SHARE · AreaClosedError. RED 2건 → GREEN.
- ③ 확인: API가 꺼진 시스템 아래 영역 다시 사용 · 되살리기를 허용 → F-1904.
- G1: typecheck · lint 통과, vitest apps/collab 403, 통합 work-touch 11, E2E p6-bypass 11 통과(메모리 12.5 ~ 13.2GB). **collab.server 통합 전체 파일 간헐 실패 7번 중 5번** — 시스템 다시 켠 뒤 새 연결 첫 쓰기에서 ACK(seq 0 · n 1)인데 ydoc_updates 0 · stats.stored 0(서버 문서엔 내용 있음). 앞쪽 HR 문서 연결 시험과 HR 시스템 off/on이 함께일 때만 재현, 407 첫 시험(:278)도 그 뒤 실패. 원인 미확인 — ACK가 저장 없이 나가는 제품 버그 가능성. store.ts 바꾼 줄 커버리지 측정 못 함.
- 자진 보고: .tmp 로그 2개를 커밋했다가 뺌(eec014f7), RED 로그가 Playwright 실행 때 지워짐(요약만) → 수용.
- 판정: 간헐 실패는 막는 실패(G1 미통과). 원인 판정을 위해 리뷰 1(Sol)에 '간헐 실패 원인' 분석을 함께 요청 → 결과로 수정 1 범위 결정.
