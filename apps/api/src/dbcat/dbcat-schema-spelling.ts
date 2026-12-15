/**
 * 비교(dbcatMatch)에 넘길 원천 스키마 철자(T-P5-211 — 실제 MySQL 시험에서 찾은 버그).
 * MySQL 원천은 스키마를 대소문자 구분 없이 찾는데(추출 SQL · 올리기 판정), 비교는 원천 철자를 그대로 써서
 * 모델에만 있는 테이블의 ALTER 초안이 `App`.`T_NEW`처럼 DB에 없는 철자로 나왔다(lower_case_table_names=0이면 ‘Unknown database’).
 * MySQL이면 판에 실제로 있는 철자로 바꾼다 — 원천과 똑같은 철자가 판에 있으면 그것, 없으면 판에서 먼저 나온 것, 판에 없으면 원천 그대로. 순서는 원천 그대로.
 * 나머지 DBMS는 대소문자가 다르면 다른 스키마라 바꾸지 않는다.
 */
import { dbcatSchemaKey, type DbcatData, type DbcatDbms } from '@neodb/domain';

export function dbcatMatchSchemas(dbms: DbcatDbms, schemas: readonly string[], data: Pick<DbcatData, 'tables'>): string[] {
  if (dbms !== 'MySQL') return schemas.map(String);
  const seen = new Map<string, string[]>();
  for (const t of data.tables) {
    const k = dbcatSchemaKey(dbms, t.s), L = seen.get(k);
    if (!L) seen.set(k, [t.s]); else if (!L.includes(t.s)) L.push(t.s);
  }
  return schemas.map((x) => { const L = seen.get(dbcatSchemaKey(dbms, x)); return !L ? String(x) : L.includes(x) ? x : L[0]!; });
}
