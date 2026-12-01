# 리뷰 지시 — DB 카탈로그 C1(파일 수집 + 조회) 1차 (읽기 전용)

너는 NeoDB 리뷰어다. 파일을 고치지 말고 검토만 한다. 모든 글은 한국어.

- 기준
  - 플랜 `docs/ux/review/customer-feedback-1201/02-db-catalog-plan.md`(§1 수집 대상 · §2.1 파일 수집 · §3 처리 흐름 · §6 화면 · §7 권한 · §10.1 사용자 결정 CAT-2 · CAT-4 · CAT-8 · 권한 승인)
  - 계약 `docs/ux/review/customer-feedback-1201/03-c1-contract.md`(범위 · 권한 3개 · 저장 키 · 형식 v1 · 막음/경고 · 공용 함수 · 시드)
  - 권한 `docs/ux/15-rbac.md` §2 · §3 · §4(R-17 숨김 · 흐리게 + 이유), 디자인 `docs/ux/01-design-guide.md`
  - 설계 `docs/arch/01-backend-architecture-v1.md` §3 · §4 · §13, `docs/arch/03-infrastructure-design-v1.md` §8
- 변경: `git diff b5a591f..fb29eef` (커밋 fb29eef)
  - 목업: `docs/ux/mockups/db-catalog.html`(새 화면 SC-50) · `docs/ux/mockups/assets/dbcat.js`(새 공용 함수) · `assets/app.js`(PERMS · 메뉴 · 화면 목록 · 도움말) · `system.html`([DB 카탈로그] 버튼)
  - 권한: `packages/rules/src/perms.ts` · `packages/rules/test/matrix.test.ts` · `e2e/rbac/perm-matrix.json` · `docs/impl/rbac-matrix.md`
  - 추적: `docs/impl/trace/behaviors/db-catalog.json` · `assign.json`(RV-R05 → P5)
- 목업 서버 http://localhost:5178 — 예: `db-catalog.html?system=RQMS&as=kim`(모델러+DA), `&as=lee`(DA+Admin, 원천 관리), `&as=hyun`(기관 담당자, 보기만), `&as=park`(외주 모델러), `&as=choi`(통합ERP만 담당), `db-catalog.html?system=ERP`(판 없음). `&audit=1`을 붙이면 역할을 저장하지 않는다. 데이터는 localStorage `dbm-dbcat-src` · `dbm-dbcat-snap`.

## 볼 것
1. 플랜 · 계약 · 사용자 결정(CAT-2 · 4 · 8 · 권한 승인)이 빠짐없이 · 정확히 반영됐는지. 계약과 구현(함수 · 반환 · 저장 키 · 문구)이 다른 곳.
2. 파일 읽기 · 검증의 정확성: CSV 파서(따옴표 · 줄바꿈 · BOM · 빈 줄), 종류 판별, 필수 열, 같은 종류 둘, 스키마 밖 · 중복 · 고아 행, PK · FK 경고, 상한(100MB · 50만 행), 인코딩(UTF-8 → CP949). 잘못된 파일이 저장되거나 맞는 파일이 막히는 경로.
3. 추출 SQL(Oracle · Tibero · PostgreSQL · MySQL)이 실제 DBMS에서 돌고 형식 v1 열을 내는지(문법 · 조인 · 대소문자 · 시스템 스키마 제외 · 권한).
4. 판 불변성 · 판 비교(dbcatDiff) 정확성, 판 저장 · 원천 저장의 감사 실패 되돌림, 저장 공간 실패.
5. 권한 · 보안: dbcat.view/collect/source 역할 · 범위, 화면 숨김 · 흐리게 + 이유, 실행 직전 재확인(liveCan), 이스케이프(파일 이름 · 코멘트 · 컬럼명 — 저장형 XSS), 데이터 값을 모으지 않는다는 원칙.
6. 화면 · UX: 디자인 가이드 · 다른 목록 화면 규칙(주소 상태 · 빈 상태 · 필터 칩 · 선택 패널 · 키보드 · 접근성), 문구, 1920 화면 배치, 다음 단계(C2 · C4) 안내.
7. 다른 화면 · 기존 동작 회귀(system.html · 상단 메뉴 · 화면 목록 · 권한 행렬 기존 행).
8. 문서(플랜 · 계약 · 15-rbac · 추적 · 작업 목록)와 목업이 서로 맞는지.

## 출력
발견 표(ID `<접두>-nn` · 치명/높음/중간/낮음 · 파일:줄 · 내용 · 재현 · 고칠 방법), 마지막 줄 요약(치명 n · 높음 n · 중간 n · 낮음 n).
- 중요도 기준: 치명 = 잘못된 데이터가 저장되거나 권한 · 보안이 뚫림, 높음 = 계약 · 결정과 다르거나 주요 흐름이 막힘, 중간 · 낮음 = 개선.
