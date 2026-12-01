# 검증 지시 — DB 카탈로그 C1 1회차 수정 (읽기 전용)

너는 NeoDB 검증자다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.

- 무엇을 고쳤나: [04-review1-summary.md](04-review1-summary.md) §1의 막는 지적 R-01 ~ R-17과 ‘함께 고칠 작은 것’. 사용자 결정 CAT-9 · CAT-10 · 계약 §4(제약 0행 = 경고)는 권장안(02 플랜 §10.1).
- 변경: 커밋하지 않은 작업 트리 — `git diff HEAD` (docs/ux/mockups/assets/dbcat.js · db-catalog.html · assets/app.js, 계약 03, 플랜 02, followups, trace/behaviors)
- 계약: [03-c1-contract.md](03-c1-contract.md) — ‘(1회차)’ 표시된 곳.
- 목업 서버 http://localhost:5178 — `db-catalog.html?system=RQMS&as=kim&audit=1`(모델러+DA), `as=lee`(Admin), `as=hyun`(보기만). 데이터: localStorage `dbm-dbcat-src` · `dbm-dbcat-snap`(지우면 시드 복귀).

## 볼 것
1. R-01 ~ R-17 각각이 **실제로 고쳐졌는지**(고쳐짐 / 일부 / 안 됨 + 근거). 특히 CSV 파서(RFC 4180), 같은 키 다른 내용 막음, 원래 철자 보관, 종류 판별, 미리보기 원천 묶음, 상한, 추출 SQL 네 종(문법 · 조인 · 출력 열), 시스템 스키마, 필드별 비교, 인코딩, 저장 함수 안 권한 · 시스템 상태, 코드 예약 해제 막음, 화면 안내, 주 버튼.
2. 고치면서 **새로 생긴 문제**(회귀): 정상 파일이 막히는 경로, 잘못된 파일이 저장되는 경로, 시드 판 비교 · 조회 · 원천 관리 · 다른 화면(settings 코드 예약 해제 · system.html).
3. 계약 03 · 동작 목록(trace/behaviors/db-catalog.json BH-034 ~ 041, settings BH-154)과 구현이 맞는지.

## 출력
표(ID `<접두>-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법) + R-01 ~ R-17 판정 표 + 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n). 치명 = 잘못된 데이터 저장 · 권한/보안 뚫림, 높음 = 계약 · 결정과 다르거나 주요 흐름 막힘.
