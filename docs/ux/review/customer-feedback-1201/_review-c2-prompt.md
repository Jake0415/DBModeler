# 리뷰 지시 — DB 카탈로그 C2(모델 비교 · DB 기준 표준 준수) 1차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다(결과 파일 하나만 쓴다). 모든 글은 한국어.

- 기준: 계약 [05-c2-contract.md](05-c2-contract.md)(범위 · 권한 · 비교 규칙 · 제외 규칙 · ALTER 초안 · 준수 판정 · 화면 · 시드 · 결정 CAT-11 ~ 15), 플랜 [02-db-catalog-plan.md](02-db-catalog-plan.md) §5.1 · §5.2 · §6 · §8, C1 계약 [03-c1-contract.md](03-c1-contract.md), 권한 `docs/ux/15-rbac.md`, 디자인 `docs/ux/01-design-guide.md`.
- 변경: 커밋하지 않은 작업 트리 `git diff HEAD` — `docs/ux/mockups/assets/dbcat.js`(C2 절 · 시드 조정), `db-catalog.html`(탭 ④ · ⑤ · 원천 관리 제외 규칙), `system.html`, `ddl.html`(DBMS 비교 패널), `outputs.html`, `assets/app.js`(PAGE_GUIDE), `docs/impl/trace/behaviors/*.json`.
- 목업 서버 http://localhost:5178 — `db-catalog.html?system=RQMS&as=kim&audit=1&tab=match` · `&tab=conform`, `as=lee`(Admin — 제외 규칙), `as=hyun`(보기만), `system=ERP`(판 없음), `system.html?system=RQMS`, `ddl.html?area=rq` · `area=risk` 의 [DBMS 비교], `outputs.html?area=rq`. 데이터: localStorage `dbm-dbcat-src` · `dbm-dbcat-snap`(지우면 시드).

## 볼 것
1. 계약과 구현이 같은지(함수 · 반환 · 문구 · 주소 상태 · 결정 CAT-11 ~ 15).
2. **비교 정확성**: 모델 테이블 고르기(물리명 없음 · 참조 엔터티 · 지운 항목 · 두 영역 중복), 짝 맞추기(대소문자), 타입 정규화 · 길이 · 정밀도 · 소수점 · NULL · PK · FK 비교, 일치율 분모 · 영역 미배정, 확정본 없음, 제외 규칙(패턴 · YYYYMMDD · 시스템 컬럼 · 뷰). 틀린 일치율이 나오는 경로.
3. **ALTER 초안**: 네 DBMS 문법, 위험한 문장(DROP · 길이 줄임 · LOB), 이름 인용 · 스키마, 모델 타입이 다른 DBMS에 그대로 들어가는 문제.
4. **표준 준수 판정**: 용어 · 단어 색인, 도메인 물리 타입 비교, 공통/기관 집계 정의, 사용 중지 · 지운 사전 항목, 코멘트 단서.
5. 권한 · 보안: dbcat.view 범위와 모델 노출(model.view), 제외 규칙 저장(liveCan · 시스템 상태 · 감사 · 되돌림), CSV · SQL 내려받기 이스케이프(CSV 수식 주입 포함), 화면 이스케이프.
6. 화면 · UX: 탭 ④ · ⑤ 배치 · 문구 · 빈 상태 · 필터 · 큰 판(500행 제한), 시스템 홈 칸, ddl.html 패널, outputs 카드 — 디자인 가이드 · 목록 표준.
7. 회귀: C1(수집 · 이력 · 테이블 탭 · 판 비교 · 시드 판 비교 ‘테이블 +1 · 컬럼 변경 1’), ddl.html 다른 동작, system.html · outputs.html 기존 동작.

## 출력
표(ID `<접두>-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n). 치명 = 잘못된 결과(일치율 · 판정)가 나오거나 권한 · 보안이 뚫림, 높음 = 계약 · 결정과 다르거나 주요 흐름이 막힘, 중간 · 낮음 = 개선.
