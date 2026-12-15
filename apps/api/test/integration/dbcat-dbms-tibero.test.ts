import { describe, it } from 'vitest';

// T-P5-211 — Tibero 표본은 고객 파일이라 자리만 둔다(fixme). Tibero는 공개 컨테이너 이미지가 없고(설치 · 라이선스 필요),
// 03-test-plan §7 ‘추출 SQL’ 행이 Tibero는 고객 표본 파일로 확인하도록 정했다. 받으면 e2e/fixtures/dbcat/tibero/에 넣고 아래를 채운다:
// 고객이 추출 SQL(dbcatSql dbms=Tibero)을 실제 Tibero에서 실행해 저장한 tables.csv · columns.csv · constraints.csv → 형식 v1 · 올리기 막음 없음 ·
// 구체화 뷰 한 번 · 파티션 자식 제외 · 같은 이름 FK. Tibero용 SQL 글이 Oracle 딕셔너리에서 같은 결과를 내는지는 dbcat-dbms-oracle.test.ts가 본다.
// 실행되지 않은 시험이므로 통과가 아니다(시험 계획 §0-2) — followups 후보로 보고.
describe('통합: DB 카탈로그 추출 SQL — 실제 Tibero(T-P5-211)', () => {
  it.todo('fixme: Tibero 고객 표본(추출 SQL 실행 결과 CSV 3개)을 받으면 형식 v1 · 올리기 판정 · 경계 사례를 단언 — 고객 파일 대기(공개 Tibero 이미지 없음)');
  it.todo('fixme: Tibero에서 ALTER 초안(dbms=Tibero) 문법 실행 — Tibero 서버 접근 필요(고객 환경)');
});
