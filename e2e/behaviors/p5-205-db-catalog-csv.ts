// DB 카탈로그(T-P5-205) 시험 CSV — E2E(p5-205-db-catalog.spec.ts)와 단위 시험(apps/web/test/db-catalog-parse.test.ts)이 같은 글을 쓴다.
// 단위 시험은 이 글을 실제 파서(domain dbcatParse)에 넣어 E2E가 기대하는 막음 · 경고 건수를 서버 없이 증명한다.

/** 기본 세 파일(테이블 2 · 컬럼 3 · 제약 4행) — extra는 테이블 파일 끝에 붙는 행 */
export const dbcatBaseCsv = (schema: string, extra = ''): { name: string; text: string }[] => [
  { name: 'tables.csv', text: `SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS,NUM_ROWS\n${schema},PRJ_M,TABLE,프로젝트,10\n${schema},PRJ_MBR_D,TABLE,프로젝트 구성원,20\n${extra}` },
  { name: 'columns.csv', text: `SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,CHAR_USED,DATA_PRECISION,DATA_SCALE,NULLABLE,COMMENTS\n${schema},PRJ_M,1,PRJ_ID,NUMBER,,,15,,N,프로젝트 ID\n${schema},PRJ_MBR_D,1,PRJ_ID,NUMBER,,,15,,N,\n${schema},PRJ_MBR_D,2,MBR_ID,VARCHAR2,20,B,,,N,구성원 ID\n` },
  { name: 'constraints.csv', text: `SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION,R_TABLE_NAME,R_COLUMN_NAME,DELETE_RULE\n${schema},PRJ_M,PK_PRJ_M,P,PRJ_ID,1,,,\n${schema},PRJ_MBR_D,PK_PRJ_MBR_D,P,PRJ_ID,1,,,\n${schema},PRJ_MBR_D,PK_PRJ_MBR_D,P,MBR_ID,2,,,\n${schema},PRJ_MBR_D,FK_MBR_PRJ,R,PRJ_ID,1,PRJ_M,PRJ_ID,CASCADE\n` },
];

/**
 * BH-db-catalog-034 — 대소문자만 다른 테이블 CI_T · ci_t(컬럼 ID 하나씩).
 * 목업 dbcat.js(373 ~ 377줄)는 테이블 묶음(ERP.CI_T / ERP.ci_t)과 컬럼 묶음(CI_T.ID / ci_t.ID)을 따로 세므로 경고는 2건이다.
 */
export const dbcatBh034Csv = (schema: string): { name: string; text: string }[] => {
  const [t, c, k] = dbcatBaseCsv(schema, `${schema},CI_T,TABLE,대문자,1\n${schema},ci_t,TABLE,소문자,1\n`);
  return [t!, { name: 'columns.csv', text: `${c!.text}${schema},CI_T,1,ID,NUMBER,,,10,,N,\n${schema},ci_t,1,ID,NUMBER,,,10,,N,\n` }, k!];
};
/** BH-034 경고 — 이름 · 건수 · 보기(파서 표본과 같은 순서) */
export const BH034_WARN = { k: '대소문자만 다른 이름(따로 저장 — 모델 비교에서는 구분되지 않을 수 있음)', n: 2, samples: ['ERP.CI_T / ERP.ci_t', 'CI_T.ID / ci_t.ID'] } as const;
