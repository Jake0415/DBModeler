# T-P6-G6B5 리뷰 · 판정

- 리뷰 1(Sol medium): 치명 0 · 높음 4 · 중간 2. 01 F-1855 물리 기준 생성 중 후보 정리가 문서를 바꿈 · 02 F-1580 checkNginxConf가 미리보기 위치 proxy_pass 대체를 못 잡음 · 03 F-1388 BH-settings-088 SSO만 등록 안내 없음 · 04 F-1763 BH-061 전체 파일 실패(→ D-198 이미 넘김, 막지 않음) · 05 중간 F-1054 초기 Referer 경로 미검증(→ D-198 추가) · 06 중간 StrictMode 토스트 두 번(→ F-1916).
- 판정: 수정 1(opus medium, t-p3-106) — 01 · 02(정적 검사까지 — 실제 nginx 100 MiB 경유는 D-198 G7E) · 03.
- 수정 1(opus medium — 9711cf2e ~ 169667b2): 01 후보 정리 직전 writable() 재확인 · 바뀐 것만 알림 · 02 checkNginxConf dbcat 위치 proxy_pass 하나 · api 업스트림 · return 없음(깨진 설정 7건) · 03 SSO만 등록 안내(목업 633줄 문구) + E2E settings-users-p4 17 통과. vitest 241 통과. prod-lib.mjs 파일 커버리지 60.6%(새 줄은 다 지남). E2E RED는 단위로 대신(자진 보고). 재리뷰 1(Sol medium) 진행.
- 재리뷰 1(Sol medium): 치명 0 · 높음 1(TP6G6B5-RR1-01 — 이전 01 안 고쳐짐: 쓰기 보류 해제 때 렌더가 없으면 후보 정리가 밀림). 02 · 03 고쳐짐. 판정: 수정 2(opus medium, t-p3-106) — RR1-01.
- 수정 2(opus medium — 58d7b87f RED · 222e39d7): usePhysSync 첫 기준 보류를 상태(held)로도 — 해제 때 다시 그림. 실제 두 훅 시험 2건(성공 · 409) · model-cand-writable 4 · model-p3-015a-page 24 통과. 재리뷰 2(Sol medium) 진행.
- 재리뷰 2(Sol medium): 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과(RR1-01 고쳐짐). 병합.
