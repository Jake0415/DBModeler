import { describe, expect, it } from 'vitest';
import type { DbcatData } from '@neodb/domain';
import { dbcatMatchSchemas } from '../src/dbcat/dbcat-schema-spelling.js';

// T-P5-211 — 실제 MySQL 시험에서 찾은 버그: 원천 스키마를 DB와 다른 철자(App)로 등록하면 모델에만 있는 테이블의 ALTER 초안이
// `App`.`T_NEW`로 나와 lower_case_table_names=0(리눅스 기본) 서버에서 ‘Unknown database’로 실패했다.
// 비교에 넘기는 스키마를 판에 실제로 있는 철자로 맞춘다(MySQL만 — 나머지 DBMS는 대소문자가 다르면 다른 스키마).
const data = (...s: string[]): DbcatData => ({
  tables: s.map((x, i) => ({ s: x, t: `T${i}`, ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' })),
  columns: [], cons: [],
});

describe('dbcatMatchSchemas — 비교에 넘길 원천 스키마 철자(T-P5-211)', () => {
  it('MySQL — 판에 있는 철자로 바꾸고 순서는 원천 그대로', () => {
    expect(dbcatMatchSchemas('MySQL', ['App', 'APP2'], data('app2', 'app'))).toEqual(['app', 'app2']);
  });
  it('MySQL — 판에 없는 스키마는 원천 철자 그대로', () => {
    expect(dbcatMatchSchemas('MySQL', ['App', 'Gone'], data('app'))).toEqual(['app', 'Gone']);
  });
  it('MySQL — 판에 철자만 다른 둘이 있으면 원천과 똑같은 철자 우선, 없으면 먼저 나온 것', () => {
    expect(dbcatMatchSchemas('MySQL', ['App'], data('APP', 'App'))).toEqual(['App']);
    expect(dbcatMatchSchemas('MySQL', ['app'], data('APP', 'App'))).toEqual(['APP']);
  });
  it('Oracle · Tibero · PostgreSQL — 바꾸지 않는다(대소문자가 다르면 다른 스키마)', () => {
    for (const d of ['Oracle', 'Tibero', 'PostgreSQL'] as const) expect(dbcatMatchSchemas(d, ['App'], data('app'))).toEqual(['App']);
  });
  it('원천 배열을 바꾸지 않는다', () => {
    const src = Object.freeze(['App']);
    expect(dbcatMatchSchemas('MySQL', src, data('app'))).toEqual(['app']);
    expect(src).toEqual(['App']);
  });
});
