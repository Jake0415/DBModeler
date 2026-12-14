# T-P4-G4FIX 기록

- main G4(f61bce60 기준) vitest 1 실패: scripts/test/collab-e2e-env.test.ts:125 — G6S3(a02b01c1)이 api 서버 env에 모의 IdP 값을 더해 옛 정확 일치 단언이 깨짐(G6S3 G1이 이 파일을 돌리지 않음).
- 고침 a4700a83: collab 4키 정확 비교 + OTHER 없음 + 나머지 키는 모의 IdP 값만 + web은 정확 일치. 시험만 9줄 — 조정자가 diff를 보고 리뷰 생략(도구 작업, 단언 약화 없음).
- 작업자 보고: vitest scripts/test 37파일 1292 통과 · typecheck · lint 0.
