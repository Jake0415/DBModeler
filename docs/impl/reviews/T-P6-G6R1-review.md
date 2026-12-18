# T-P6-G6R1 리뷰 · 판정

- 처음(opus medium, t-p3-101 — 4c5b09f7, 시험 6파일만): A1 model-work CONDITIONAL에 lifeState · purgeDate · A2 p4-206 exportCsv 인자 자리 · B collab batch.import 접속 ACK 경합(대기 조건) · C model-g6b04 7건 = T-P6-R06(16a776fd) 처음 물리 기준 보류 → mkModel이 기준을 미리 잡음 · D model-g6b05 · model-p3cov 테스트마다 연 컨텍스트를 afterEach로 닫음(크롬 32개 · 6.8GB 누적 → Target crashed).
- 리뷰 1(Sol medium): 치명 0 · 높음 1(TP6G6R1-01 — work=null 처음 열기에서 기준 저장이 기한 뒤 끝나면 [다시 불러오기]가 계속 409, 화면을 다시 열어야 편집) · 중간 0. 관문 새 실패 model-g6b03:1508 · model-g6f01:193 · 208 · 244도 같은 원인으로 판단.
- 판정: 수정 1(opus medium) — 01 + 관문 새 실패 4.
- 수정 1(b11c931b RED · e3f9a9ee): [다시 불러오기]가 GET phys-basis 먼저 · pm 도착 시 해제 · g6b03 10그룹 · g6f01 준비에 basisReady.
- 재리뷰 1(Sol medium): 치명 0 · 높음 2(RR1-01 GET 기준을 지금 문서와 대조 없이 해제 · RR1-02 조회 실패 · 화면 닫힘에도 POST — 둘 다 수정 1이 만든 회귀). 01 부분 해결.
- 판정: 수정 2(opus medium) — RR1-01 · RR1-02.
- 수정 2(ca5e1ccc RED · c140b190): 본문 대조(syncListOf 대기 0)일 때만 해제 · GET 명시 null + 같은 화면 · 편집 가능일 때만 POST · 화면 닫힘 starting 정리.
- 재리뷰 2(Sol medium): 치명 0 · 높음 0 · 중간 1(RR2-01 GET 200 {}의 basis 누락을 기준 없음으로 — 기존 경계 → F-1923). RR1-01 · RR1-02 고쳐짐 — 통과. 병합.
