# T-P6-408 리뷰 기록

## 처음 구현(opus-5-5 medium — 817c8095 RED · dd0f10e0 GREEN · 5b833ed9 · eec014f7 · 1aea0dfc)
- 열기 · 안전망: readTarget · readVersion · readAreaState가 catalog.systems를 이어 영역 off · 시스템 off · 시스템 삭제를 조회 전용. saveBatch 시스템 → 영역 FOR SHARE · AreaClosedError. RED 2건 → GREEN.
- ③ 확인: API가 꺼진 시스템 아래 영역 다시 사용 · 되살리기를 허용 → F-1904.
- G1: typecheck · lint 통과, vitest apps/collab 403, 통합 work-touch 11, E2E p6-bypass 11 통과(메모리 12.5 ~ 13.2GB). **collab.server 통합 전체 파일 간헐 실패 7번 중 5번** — 시스템 다시 켠 뒤 새 연결 첫 쓰기에서 ACK(seq 0 · n 1)인데 ydoc_updates 0 · stats.stored 0(서버 문서엔 내용 있음). 앞쪽 HR 문서 연결 시험과 HR 시스템 off/on이 함께일 때만 재현, 407 첫 시험(:278)도 그 뒤 실패. 원인 미확인 — ACK가 저장 없이 나가는 제품 버그 가능성. store.ts 바꾼 줄 커버리지 측정 못 함.
- 자진 보고: .tmp 로그 2개를 커밋했다가 뺌(eec014f7), RED 로그가 Playwright 실행 때 지워짐(요약만) → 수용.
- 판정: 간헐 실패는 막는 실패(G1 미통과). 원인 판정을 위해 리뷰 1(Sol)에 '간헐 실패 원인' 분석을 함께 요청 → 결과로 수정 1 범위 결정.

## 리뷰 1(Sol medium — main...1aea0dfc) — 치명 0 · 높음 2 · 중간 1
- [TP6408-01] 높음 · collab.server.test.ts:190 · 242 · 407 첫 시험 — 시험이 acked 누적 값을 기준으로 삼아 초기 동기화 ACK({seq 0, n 1}, 갱신 행 없음)를 편집 저장 ACK로 착각 → **간헐 실패 원인은 시험 경합, 제품 버그 아님**(서버는 새 내용 없는 SyncStep2에 현재 순번 ACK — 407 이전부터의 경로).
- [TP6408-02] 높음 · apps/collab/src/edit/run.ts:167 — 서버 편집 명령(휴지통 영구 삭제 등)이 시스템 off · 삭제를 확인하지 않고 갱신 추가(API 사전 확인도 영역 off만). F-1904로 다시 켠 영역에서 D-195 ① 위반.
- [TP6408-03] 중간 · store.ts:240 — 시스템 잠금과 잠근 영역 소속 대조 없음 → F-1905.
- 판정: 01 · 02 막는 실패 → 수정 1(opus-5-5 medium, 완료 조건 collab.server 5회 연속 통과). 03 → F-1905.

## 수정 1(opus-5-5 medium — 46c9a9c3 · e5651ab9 · 4f602a10 · d1888e21 · dfeac6ed)
- TP6408-01: connectSynced(초기 동기화 ACK까지 받은 뒤 기준값) · savedEdit(편집 전 순번보다 큰 seq ACK + 그 순번까지 DB 갱신 재생으로 엔터티 확인) — F-1899 두 시험 · P6A 세 시험 · 469줄 검증 거부 시험(같은 경합).
- TP6408-02: collab run.ts judge가 잠근 시스템 행 off · deleted_at → not_edit(멱등 재응답 순서 유지), API model-edit 사전 확인 시스템 off · 삭제면 409 archived. RED: edit-rpc · model-p3 새 시험 수정 전 실패.
- 보고: typecheck · lint 통과, vitest apps/collab 403/0/0, collab.server 5회 연속 32/32, edit-rpc 15, p6-202-area-life 59, model-p3 19(메모리 12.4 ~ 12.6GB). 커버리지 run.ts 93.75% · model-edit.service 100% · store.ts 바뀐 줄 모두 실행.
- 자진 보고: API RED 커밋 때 collab run.ts 수정이 작업 트리에 있었음(API src는 RED 뒤) → 수용.

## 재리뷰 1(Sol medium — 1aea0dfc..dfeac6ed) — 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과
- TP6408-01 · 02 해결. 판정: 통과 → 병합(409 목업과 함께 G4).
- G4(main f0cc490c + 409 병합 ed39b14a) 통과 — 797 파일 · 13380 · push. 병합 확인 E2E는 T-P6-410 병합 확인(M05)에 합침(p6-bypass · system-p3cov · model-p3cov — 408 공동 편집 · 410 시스템 홈 함께).
- **병합 확인 E2E M05**(main 52c4db51, t-p3-107 · opus medium, 기본 설정 workers=1): p6-bypass 11/0/0 · p6-matrix 16/0/0 · system-p3cov 41/0/1(410 보관함 2건 통과, 건너뜀 = 기존 fixme F-1838) · model-p3cov 52/0/3(기존 fixme D-070 · F-1837) — **통과**, 재실행 없음. F-1902 접합 4개를 시험 동안만 떼고 같은 대상으로 복구(작업자 보고).
