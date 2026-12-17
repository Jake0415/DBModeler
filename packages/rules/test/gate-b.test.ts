import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { GATE_B_RULES, type FieldRule } from '@neodb/domain';
import { ddl, gateB, gateBPasses, isDbmsReserved, type DdlModel } from '../src/index.js';
import { A, E, input, model, type MutModel } from './fixtures/ddl/model.js';

/** T-P2-701 게이트 B(출력 전 점검) — 목업 ddl.html 206 ~ 222 · 230 ~ 283줄, Q-3(문법 오류 차단 · 표준 위반 · FK 누락 경고). */
const one = (attrs: ReturnType<typeof A>[], o: Partial<ReturnType<typeof E>> = {}): MutModel => ({ entities: [E('t1', '표', 'T1', attrs, o)], relations: [] });
const PHYS_RULE: FieldRule = { lvl: 'block', max: 20, min: null, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true, noDoubleSep: true, noReserved: true };

describe('[F-1773] 게이트 B — 가져온 물리 타입(VARCHAR2 등)은 이 시스템 매핑의 물리 타입이면 그대로 출력(목업 app.js typeStr · ddl.html 209)', () => {
  const m = (): DdlModel => ({
    entities: [E('t1', '고객', 'CUST_M', [
      A('c1', '고객번호', 'CUST_NO', 'VARCHAR2', 10, { pk: true, nn: true }),
      A('c2', '금액', 'AMT', 'number', 15, { scale: 2 }),
      A('c3', '등록일', 'REG_DT', 'DATE', null),
      A('c4', '모름', 'UNK', 'ZZTYPE', 5),
    ])],
    relations: [],
  });
  it('[F-1773] Oracle — VARCHAR2(10) · number(15,2) · DATE는 막지 않고 그대로, 매핑에 없는 이름(ZZTYPE)은 지금처럼 매핑 없음 차단', () => {
    const r = ddl(input('Oracle', { model: m() }));
    const col = r.gate.block.filter((f) => f.id === 'GB-COL-TYPE').map((f) => f.msg);
    expect(col).toEqual(['고객.모름: 타입 없음 — 매핑 없음(ZZTYPE)']);
    const g = gateB(input('Oracle', { model: { ...m(), entities: [{ ...m().entities[0]!, attrs: m().entities[0]!.attrs.slice(0, 3) }] } }));
    expect(g.block.filter((f) => f.id === 'GB-COL-TYPE')).toEqual([]);
    const text = ddl(input('Oracle', { model: { ...m(), entities: [{ ...m().entities[0]!, attrs: m().entities[0]!.attrs.slice(0, 3) }] } })).text;
    expect(text).toMatch(/CUST_NO\s+VARCHAR2\(10\)/);
    expect(text).toMatch(/AMT\s+NUMBER\(15,2\)/); // 검증된 조각으로 다시 조립 — 이름은 대문자(TP6R05-01)
    expect(text).toMatch(/REG_DT\s+DATE\b/);
  });
  it('[F-1773] 다른 DBMS의 매핑에 없는 물리 이름(PostgreSQL에서 VARCHAR2)은 지금처럼 매핑 없음 차단 · 빈 타입은 타입 없음', () => {
    const g = gateB(input('PostgreSQL', { model: { entities: [E('t1', '고객', 'CUST_M', [A('c1', '고객번호', 'CUST_NO', 'VARCHAR2', 10, { pk: true }), A('c2', '빈', 'EMPTY', null, null)])], relations: [] } }));
    expect(g.block.filter((f) => f.id === 'GB-COL-TYPE').map((f) => f.msg)).toEqual(['고객.고객번호: 타입 없음 — 매핑 없음(VARCHAR2)', '고객.빈: 타입 없음']);
  });

  // 리뷰 TP6R05-01: 원문을 그대로 넣지 않고 DBMS별로 이름 · 인수 개수 · 숫자 인수 · 수식어를 검증한 뒤 다시 조립한다
  const run = (dbms: string, rows: [string, number | null, number | null][]) => {
    const attrs = rows.map(([t, len, scale], k) => A(`c${k}`, `열${k}`, `COL_${k}`, t, len, scale != null ? { scale } : {}));
    const r = ddl(input(dbms, { model: { entities: [E('t1', '표', 'T1', attrs)], relations: [] } }));
    const blocked = r.gate.block.filter((f) => f.id === 'GB-COL-TYPE').map((f) => f.msg);
    const col = (k: number): string => new RegExp(`COL_${k}\\s+([^\\n]*?),?\\n`).exec(r.text + '\n')?.[1] ?? '';
    return { blocked, col, text: r.text };
  };
  it('[F-1773] 정상 물리 타입 — 괄호 안 인수 · 속성 길이 · BYTE/CHAR · TIME ZONE 수식어는 검증된 조각으로 다시 조립(공백 정리 · 대문자)', () => {
    const o = run('Oracle', [
      ['varchar2( 20  char )', null, null], ['NUMBER(10, 2)', null, null], ['TIMESTAMP(6) WITH TIME ZONE', null, null],
      ['timestamp  with local time zone', 6, null], ['DATE', 7, null], ['NUMBER', 12, null], ['CHAR', null, null],
    ]);
    expect(o.blocked).toEqual([]);
    expect([0, 1, 2, 3, 4, 5, 6].map(o.col)).toEqual([
      'VARCHAR2(20 CHAR)', 'NUMBER(10,2)', 'TIMESTAMP(6) WITH TIME ZONE', 'TIMESTAMP(6) WITH LOCAL TIME ZONE', 'DATE', 'NUMBER(12)', 'CHAR',
    ]);
    const p = run('PostgreSQL', [['TIMESTAMP(3) WITHOUT TIME ZONE', null, null], ['NUMERIC(12,3)', null, null], ['timestamp with time zone', null, null]]);
    expect(p.blocked).toEqual([]);
    expect([0, 1, 2].map(p.col)).toEqual(['TIMESTAMP(3) WITHOUT TIME ZONE', 'NUMERIC(12,3)', 'TIMESTAMP WITH TIME ZONE']);
    const my = run('MySQL', [['DECIMAL(10,2) UNSIGNED', null, null], ['DATETIME(3)', null, null]]);
    expect(my.blocked).toEqual([]);
    expect([0, 1].map(my.col)).toEqual(["DECIMAL(10,2) UNSIGNED COMMENT '열0'", "DATETIME(3) COMMENT '열1'"]); // MySQL은 열 설명이 같은 줄
  });
  it('[F-1773] 잘못된 괄호 · 뒤에 붙은 SQL · 세미콜론 · 주석 · 인수 개수 · 범위 · 수식어 오류는 형식 오류로 차단하고 DDL에 원문이 들어가지 않는다', () => {
    const bad: [string, number | null, number | null][] = [
      ['VARCHAR2(10', null, null], ['VARCHAR2(10))', null, null], ['VARCHAR2(10); DROP TABLE T1', null, null], ['VARCHAR2(10) -- 주석', null, null],
      ['VARCHAR2(10) /* x */', null, null], ['VARCHAR2(10) DEFAULT 1', null, null], ['NUMBER(10,2,3)', null, null], ['VARCHAR2(10,2)', null, null],
      ['DATE(7)', null, null], ['VARCHAR2(5000)', null, null], ['NUMBER(5,128)', null, null], ['VARCHAR2(abc)', null, null], ['CLOB WITH TIME ZONE', null, null],
      ['NUMBER(10 CHAR)', null, null], ['TIMESTAMP WITHOUT TIME ZONE', null, null], ['VARCHAR2', 0, null], ['NUMBER', 10, -85],
    ];
    const o = run('Oracle', bad);
    expect(o.blocked).toEqual(bad.map(([t], k) => `표.열${k}: 타입 없음 — 물리 타입 형식 오류(${t})`));
    expect(o.text).not.toMatch(/DROP TABLE|--\s*주석|\/\*\s*x|DEFAULT 1\b/);
    const my = run('MySQL', [['VARCHAR(10) UNSIGNED', null, null], ['DATETIME WITH TIME ZONE', null, null]]);
    expect(my.blocked).toEqual(['표.열0: 타입 없음 — 물리 타입 형식 오류(VARCHAR(10) UNSIGNED)', '표.열1: 타입 없음 — 물리 타입 형식 오류(DATETIME WITH TIME ZONE)']);
    const pg = run('PostgreSQL', [['TIMESTAMP WITH LOCAL TIME ZONE', null, null], ['NUMERIC(10,2) UNSIGNED', null, null]]);
    expect(pg.blocked).toHaveLength(2);
    // 줄바꿈이 든 원문도 메시지는 한 줄
    const nl = run('Oracle', [['VARCHAR2(10)\n;DROP TABLE X', null, null]]);
    expect(nl.blocked).toEqual(['표.열0: 타입 없음 — 물리 타입 형식 오류(VARCHAR2(10) ;DROP TABLE X)']);
  });

  // 재리뷰 TP6R05-RR1-01: 길이 · 소수를 따로 저장한 가져온 타입은 그 인수를 받는 매핑을 먼저 — 목업 typeStr처럼 다시 붙인다
  it('[F-1773] 길이를 따로 준 타입은 인수를 받는 매핑을 먼저 고른다 — MySQL DATETIME + 3 → DATETIME(3), number + 15 · 2 → NUMBER(15,2)', () => {
    const my = run('MySQL', [['DATETIME', 3, null], ['DATETIME', null, null], ['datetime', 6, null], ['DATETIME', 0, null]]);
    expect(my.blocked).toEqual([]);
    expect([0, 1, 2, 3].map(my.col)).toEqual(["DATETIME(3) COMMENT '열0'", "DATETIME COMMENT '열1'", "DATETIME(6) COMMENT '열2'", "DATETIME(0) COMMENT '열3'"]);
    const o = run('Oracle', [['number', 15, 2], ['TIMESTAMP', 3, null], ['DATE', 7, null]]);
    expect(o.blocked).toEqual([]);
    expect([0, 1, 2].map(o.col)).toEqual(['NUMBER(15,2)', 'TIMESTAMP(3)', 'DATE']); // 인수 없는 타입(DATE)은 길이를 무시(physType과 같음)
  });

  // 재리뷰 TP6R05-RR1-02: 가변 인수는 DBMS · 타입별 범위 표(공식 문서)로, 고정 매핑(TIMESTAMP(0))은 지정 값만 — 경계값(최소 · 최대 · 밖)
  const edge = (dbms: string, ok: [string, number | null, number | null][], out: string[], ng: [string, number | null, number | null][]) => {
    const r = run(dbms, [...ok, ...ng]);
    expect(r.blocked).toEqual(ng.map(([t], k) => `표.열${ok.length + k}: 타입 없음 — 물리 타입 형식 오류(${t})`));
    expect(ok.map((_, k) => r.col(k).replace(/ COMMENT '.*$/, ''))).toEqual(out);
  };
  it('[F-1773] Oracle 인수 범위 — NUMBER p 1 ~ 38 · s -84 ~ 127(s > p · 음수 s 유효), CHAR 1 ~ 2000, VARCHAR2 1 ~ 4000, TIMESTAMP 0 ~ 9', () => {
    edge('Oracle',
      [['NUMBER(4,5)', null, null], ['NUMBER(10,-2)', null, null], ['NUMBER(1)', null, null], ['NUMBER(38,127)', null, null], ['NUMBER(38,-84)', null, null], ['NUMBER', 10, -2],
        ['CHAR(1)', null, null], ['CHAR(2000)', null, null], ['VARCHAR2(1)', null, null], ['VARCHAR2(4000)', null, null], ['TIMESTAMP(0)', null, null], ['TIMESTAMP(9)', null, null]],
      ['NUMBER(4,5)', 'NUMBER(10,-2)', 'NUMBER(1)', 'NUMBER(38,127)', 'NUMBER(38,-84)', 'NUMBER(10,-2)', 'CHAR(1)', 'CHAR(2000)', 'VARCHAR2(1)', 'VARCHAR2(4000)', 'TIMESTAMP(0)', 'TIMESTAMP(9)'],
      [['NUMBER(0)', null, null], ['NUMBER(39)', null, null], ['NUMBER(10,128)', null, null], ['NUMBER(10,-85)', null, null], ['CHAR(0)', null, null], ['CHAR(2001)', null, null],
        ['VARCHAR2(0)', null, null], ['VARCHAR2(4001)', null, null], ['TIMESTAMP(10)', null, null], ['NUMBER(10,--2)', null, null]]);
  });
  it('[F-1773] PostgreSQL 인수 범위 — TIMESTAMP · TIME 0 ~ 6(TIMESTAMP(7) 거부), NUMERIC p 1 ~ 1000 · s -1000 ~ 1000, VARCHAR · CHAR 1 ~ 10485760', () => {
    edge('PostgreSQL',
      [['TIMESTAMP(0)', null, null], ['TIMESTAMP(6)', null, null], ['TIMESTAMP', 6, null], ['TIMESTAMP(6) WITH TIME ZONE', null, null], ['NUMERIC(1)', null, null], ['NUMERIC(1000,1000)', null, null],
        ['NUMERIC(10,-1000)', null, null], ['VARCHAR(1)', null, null], ['VARCHAR(10485760)', null, null], ['CHAR(10485760)', null, null]],
      ['TIMESTAMP(0)', 'TIMESTAMP(6)', 'TIMESTAMP(6)', 'TIMESTAMP(6) WITH TIME ZONE', 'NUMERIC(1)', 'NUMERIC(1000,1000)', 'NUMERIC(10,-1000)', 'VARCHAR(1)', 'VARCHAR(10485760)', 'CHAR(10485760)'],
      [['TIMESTAMP(7)', null, null], ['TIMESTAMP', 7, null], ['TIMESTAMP(7) WITH TIME ZONE', null, null], ['NUMERIC(0)', null, null], ['NUMERIC(1001)', null, null],
        ['NUMERIC(10,1001)', null, null], ['NUMERIC(10,-1001)', null, null], ['VARCHAR(0)', null, null], ['VARCHAR(10485761)', null, null], ['CHAR(0)', null, null]]);
  });
  it('[F-1773] MySQL 인수 범위 — DECIMAL p 1 ~ 65 · s 0 ~ 30 · s ≤ p, DATETIME 0 ~ 6, CHAR 0 ~ 255, VARCHAR 기본 매핑 상한 16383', () => {
    edge('MySQL',
      [['DECIMAL(1)', null, null], ['DECIMAL(65,30)', null, null], ['DECIMAL(5,5)', null, null], ['DATETIME(0)', null, null], ['DATETIME(6)', null, null], ['CHAR(0)', null, null], ['CHAR(255)', null, null],
        ['VARCHAR(0)', null, null], ['VARCHAR(16383)', null, null]],
      ['DECIMAL(1)', 'DECIMAL(65,30)', 'DECIMAL(5,5)', 'DATETIME(0)', 'DATETIME(6)', 'CHAR(0)', 'CHAR(255)', 'VARCHAR(0)', 'VARCHAR(16383)'],
      [['DECIMAL(0)', null, null], ['DECIMAL(66)', null, null], ['DECIMAL(65,31)', null, null], ['DECIMAL(4,5)', null, null], ['DECIMAL(10,-1)', null, null], ['DATETIME(7)', null, null], ['DATETIME', 7, null],
        ['CHAR(256)', null, null], ['VARCHAR(16384)', null, null], ['VARCHAR', 16384, null], ['VARCHAR(65535)', null, null], ['VARCHAR(65536)', null, null]]);
  });
  it('[F-1773] 시스템 매핑과 DBMS 중 더 작은 상한을 쓴다 — MySQL CHAR는 매핑 상한 20, VARCHAR는 DBMS 상한 65535', () => {
    const typeMap = { code: 'SYS', rules: { C: [{ lo: 1, hi: 20, t: 'CHAR(n)' }], V: [{ lo: 1, hi: null, t: 'VARCHAR(n)' }] } };
    const model = one([A('a', '가', 'A', 'CHAR(20)', null), A('b', '나', 'B', 'CHAR(21)', null),
      A('c', '다', 'C', 'VARCHAR(65535)', null), A('d', '라', 'D', 'VARCHAR(65536)', null)]);
    const r = ddl(input('MySQL', { model, typeMap }));
    expect(r.gate.block.filter((f) => f.id === 'GB-COL-TYPE').map((f) => f.msg)).toEqual([
      '표.나: 타입 없음 — 물리 타입 형식 오류(CHAR(21))', '표.라: 타입 없음 — 물리 타입 형식 오류(VARCHAR(65536))',
    ]);
    expect(r.text).toMatch(/A\s+CHAR\(20\)/);
    expect(r.text).toMatch(/C\s+VARCHAR\(65535\)/);
  });
  it('[F-1773] 고정 매핑(PostgreSQL D → TIMESTAMP(0))만 있으면 지정 값만 — TIMESTAMP(0) · 이름만 통과, TIMESTAMP(3) 거부 · 범위 표에 없는 이름은 매핑 규칙 범위', () => {
    const sys = (rules: Record<string, { lo: number | null; hi: number | null; t: string }[]>) => ({ code: 'SYS', rules });
    const only = (dbms: string, typeMap: ReturnType<typeof sys>, rows: [string, number | null, number | null][]) => {
      const attrs = rows.map(([t, len, scale], k) => A(`c${k}`, `열${k}`, `COL_${k}`, t, len, scale != null ? { scale } : {}));
      const r = ddl(input(dbms, { model: { entities: [E('t1', '표', 'T1', attrs)], relations: [] }, typeMap }));
      return { blocked: r.gate.block.filter((f) => f.id === 'GB-COL-TYPE').map((f) => f.msg), text: r.text };
    };
    const pg = only('PostgreSQL', sys({ D: [{ lo: null, hi: null, t: 'TIMESTAMP(0)' }], T: [] }), [['TIMESTAMP(0)', null, null], ['TIMESTAMP', null, null], ['TIMESTAMP(3)', null, null], ['TIMESTAMP', 3, null]]);
    expect(pg.blocked).toEqual(['표.열2: 타입 없음 — 물리 타입 형식 오류(TIMESTAMP(3))', '표.열3: 타입 없음 — 물리 타입 형식 오류(TIMESTAMP)']);
    expect(pg.text).toMatch(/COL_0\s+TIMESTAMP\(0\)/);
    // 범위 표에 없는 이름(시스템 매핑이 쓰는 NVARCHAR2(n) 1 ~ 2000) — 매핑 규칙 범위로
    const o = only('Oracle', sys({ V: [{ lo: 1, hi: 2000, t: 'NVARCHAR2(n)' }] }), [['NVARCHAR2(2000)', null, null], ['NVARCHAR2(2001)', null, null]]);
    expect(o.blocked).toEqual(['표.열1: 타입 없음 — 물리 타입 형식 오류(NVARCHAR2(2001))']);
  });
});

describe('게이트 B — 차단 규칙', () => {
  it('[OUT-R02][BH-ddl-008] 시스템 전체 범위는 차단(조회용) — 테이블 없음 차단은 같이 나오지 않는다', () => {
    const g = gateB(input('Oracle', { opts: { preset: 'create', comments: true, fk: true, scope: 'sys' } }));
    expect(g.block.map((f) => [f.id, f.msg, f.fix])).toEqual([['GB-SCOPE-SYS', '시스템 전체는 조회용입니다 — 업무 영역별로 출력하세요', null]]);
    expect(g.counts.tables).toBe(0);
  });

  it('[OUT-R02][BH-ddl-009] 고른 테이블이 없으면 차단 · 고른 테이블만 점검 · 출력', () => {
    const g = gateB(input('Oracle', { opts: { preset: 'create', comments: true, fk: true, scope: 'pick', tables: [] } }));
    expect(g.block.map((f) => f.msg)).toEqual(['출력할 테이블이 없습니다 — 범위를 고르세요']);
    const r = ddl(input('Oracle', { opts: { preset: 'create', comments: true, fk: true, scope: 'pick', tables: ['e3'] } }));
    expect(r.text).toContain('CREATE TABLE ERP.CUSTOMER');
    expect(r.text).not.toContain('CREATE TABLE ERP.ORD');
    expect(r.gate.counts.tables).toBe(1);
  });

  it('[OUT-R02][BH-ddl-016] 테이블 물리명 없음 · 무효, 컬럼 물리명 없음 · 무효(값), 타입 없음 — 고칠 곳 표준 · 모델', () => {
    const m: DdlModel = {
      entities: [
        E('t1', '가', '', [A('c1', '일', '', 'V', 10), A('c2', '이', 'col2', 'V', 10), A('c3', '삼', 'C3', null, null), A('c4', '사', 'C4', 'ZZ', 5)]),
        E('t2', '나', 'tbl', [A('d1', '일', 'D1', 'V', 10, { pk: true })]),
        E('t3', '다', 'T3', [A('f1', '일', 'F1', 'V', null, { pk: true })]),
      ],
      relations: [],
    };
    const g = gateB(input('Oracle', { model: m }));
    expect(g.block.map((f) => [f.id, f.msg, f.fix])).toEqual(expect.arrayContaining([
      ['GB-TBL-PHYS', '가: 테이블 물리명 없음', 'std'],
      ['GB-TBL-PHYS', '나: 테이블 물리명 무효', 'std'],
      ['GB-COL-PHYS', '가.일: 물리명 없음', 'std'],
      ['GB-COL-PHYS', '가.이: 물리명 무효(col2)', 'std'],
      ['GB-COL-TYPE', '가.삼: 타입 없음', 'model'],
      ['GB-COL-TYPE', '가.사: 타입 없음 — 매핑 없음(ZZ)', 'model'],
      ['GB-COL-TYPE', '다.일: 타입 없음 — 길이 없음(V)', 'model'],
    ]));
    const f = g.block.find((x) => x.msg === '가.이: 물리명 무효(col2)')!;
    expect([f.entityId, f.attrId, f.lvl]).toEqual(['t1', 'c2', 'block']);
  });

  it('[OUT-R02][BH-ddl-016] 모델 불변식(invariants) — 호출 쪽이 계산한 결과를 차단으로, 고른 테이블 것만', () => {
    const m: DdlModel = { entities: [E('t1', '가', 'T1', [A('c1', '일', 'C1', 'V', 10), A('c2', '이', 'c1', 'V', 10)]), E('t2', '나', 'T2', [A('d1', '일', 'D1', 'V', 10)])], relations: [] };
    const invariants = [
      { code: 'attr-phys-dup', ids: ['c1', 'c2'], message: '가 안에 물리명이 같은 컬럼이 있습니다' },
      { code: 'entity-name-dup', ids: ['t2', 'zz'], message: '엔터티명이 같은 엔터티가 있습니다' },
    ];
    const g = gateB(input('Oracle', { model: m, invariants }));
    expect(g.block.filter((f) => f.id === 'GB-INVARIANT').map((f) => [f.msg, f.entityId, f.attrId])).toEqual([
      ['가.일 · 이: 가 안에 물리명이 같은 컬럼이 있습니다', 't1', 'c1'],
      ['나: 엔터티명이 같은 엔터티가 있습니다', 't2', undefined],
    ]);
    const picked = gateB(input('Oracle', { model: m, invariants, opts: { preset: 'create', comments: true, fk: true, scope: 'pick', tables: ['t1'] } }));
    expect(picked.block.filter((f) => f.id === 'GB-INVARIANT')).toHaveLength(1);
  });

  it('[OUT-R02][BH-ddl-017] 이름 길이 상한 — Oracle · Tibero 30 · PostgreSQL 63 · MySQL 64(테이블 · 컬럼 · 생성한 PK · FK 이름) — 검수 기준 수준과 무관하게 차단', () => {
    const t31 = `T${'A'.repeat(30)}`;
    const c = (dbms: 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL', phys: string) => gateB(input(dbms, { model: one([A('c1', '일', 'C1', 'V', 10, { pk: true })], { phys }) }));
    const tl = (g: ReturnType<typeof c>, phys: string) => g.block.some((f) => f.id === 'GB-NAME-LEN' && f.msg.startsWith(`표: 이름 ${phys} `));
    expect(c('Oracle', t31).block.map((f) => f.msg)).toContain(`표: 이름 ${t31} 31자 — Oracle 상한 30자를 넘습니다`);
    expect(tl(c('Tibero', t31), t31)).toBe(true);
    expect(tl(c('PostgreSQL', t31), t31)).toBe(false);
    expect(tl(c('PostgreSQL', `T${'A'.repeat(63)}`), `T${'A'.repeat(63)}`)).toBe(true);
    expect(tl(c('MySQL', `T${'A'.repeat(63)}`), `T${'A'.repeat(63)}`)).toBe(false);
    expect(tl(c('MySQL', `T${'A'.repeat(64)}`), `T${'A'.repeat(64)}`)).toBe(true);
    // 테이블명 27자 → PK 이름 T…_PK 30자는 통과, 28자 → 31자 차단(생성한 이름)
    expect(c('Oracle', `T${'A'.repeat(26)}`).block.some((f) => f.id === 'GB-NAME-LEN')).toBe(false);
    const pk = c('Oracle', `T${'A'.repeat(27)}`).block.filter((f) => f.id === 'GB-NAME-LEN');
    expect(pk.map((f) => f.msg)).toEqual([`표: 이름 T${'A'.repeat(27)}_PK 31자 — Oracle 상한 30자를 넘습니다`]);
    // 생성한 FK 이름(자식_부모_FKn) — FK 포함일 때만
    const m = model();
    m.entities[2] = { ...m.entities[2]!, phys: 'CUSTOMER_MASTER_INFO' };
    const fkOn = gateB(input('Oracle', { model: m }));
    expect(fkOn.block.map((f) => f.msg)).toContain('주문항목 → 고객: 이름 ORD_ITEM_CUSTOMER_MASTER_INFO_FK1 33자 — Oracle 상한 30자를 넘습니다');
    expect(gateB(input('Oracle', { model: m, opts: { preset: 'create', comments: true, fk: false, scope: 'area' } })).block.some((f) => f.id === 'GB-NAME-LEN')).toBe(false);
  });

  it('[OUT-R02][BH-ddl-017] 예약어 4종 — Oracle(Tibero 같음) · PostgreSQL · MySQL 표, 검수 기준과 무관하게 차단', () => {
    expect(isDbmsReserved('level', 'Oracle')).toBe(true);
    expect(isDbmsReserved('LEVEL', 'Tibero')).toBe(true);
    expect(isDbmsReserved('LEVEL', 'PostgreSQL')).toBe(false);
    expect(isDbmsReserved('LIMIT', 'PostgreSQL')).toBe(true);
    expect(isDbmsReserved('KEY', 'MySQL')).toBe(true);
    expect(isDbmsReserved('KEY', 'Oracle')).toBe(false);
    const g = (dbms: 'Oracle' | 'PostgreSQL' | 'MySQL', col: string) => gateB(input(dbms, { model: one([A('c1', '일', col, 'V', 10, { pk: true })]) })).block.filter((f) => f.id === 'GB-RESERVED');
    expect(g('Oracle', 'LEVEL').map((f) => f.msg)).toEqual(["표.일: 물리명 'LEVEL'은(는) Oracle 예약어"]);
    expect(g('PostgreSQL', 'LEVEL')).toEqual([]);
    expect(g('MySQL', 'KEY').map((f) => f.msg)).toEqual(["표.일: 물리명 'KEY'은(는) MySQL 예약어"]);
    expect(gateB(input('Oracle', { model: one([A('c1', '일', 'C1', 'V', 10)], { phys: 'TABLE' }) })).block.map((f) => f.msg)).toContain("표: 물리명 'TABLE'은(는) Oracle 예약어");
  });

  it('[OUT-R02][BH-ddl-017] 검수 기준 물리명 규칙 — 규칙 수준대로 차단 · 경고(예약어는 GB-RESERVED 하나로)', () => {
    const m = one([A('c1', '일', 'COL__X', 'V', 10, { pk: true }), A('c2', '이', 'LEVEL', 'V', 10)]);
    const blockPol = { ver: 3, model: { entity: { phys: PHYS_RULE }, attr: { phys: PHYS_RULE } } };
    const g = gateB(input('Oracle', { model: m, policy: blockPol }));
    expect(g.block.filter((f) => f.id === 'GB-POLICY').map((f) => f.msg)).toEqual(['표.일: 컬럼명(물리)에 특수문자 __ 연속(검수 기준 v3)']);
    expect(g.block.filter((f) => f.id === 'GB-RESERVED')).toHaveLength(1);
    const warnPol = { ver: 3, model: { attr: { phys: { ...PHYS_RULE, lvl: 'warn' as const } } } };
    const w = gateB(input('Oracle', { model: m, policy: warnPol }));
    expect(w.warn.filter((f) => f.id === 'GB-POLICY').map((f) => [f.lvl, f.fix])).toEqual([['warn', 'std']]);
    expect(w.block.some((f) => f.id === 'GB-POLICY')).toBe(false);
    const off = gateB(input('Oracle', { model: m, policy: { ver: 3, model: { attr: { phys: { ...PHYS_RULE, lvl: 'off' as const } } } } }));
    expect(off.block.concat(off.warn).some((f) => f.id === 'GB-POLICY')).toBe(false);
  });

  it('[OUT-R02][BH-ddl-040] 선택한 테이블 + ALTER — 범위 밖 테이블 이름 변경이 먼저 필요하면 차단', () => {
    const mk = (a: string, b: string) => ({ entities: [E('t1', '일', a, [A('x', '아이디', 'ID', 'V', 10, { pk: true })]), E('t2', '이', b, [A('y', '아이디', 'ID', 'V', 10, { pk: true })])], relations: [] });
    const g = gateB(input('Oracle', { model: mk('TB', 'TC'), base: mk('TA', 'TB'), opts: { preset: 'alter', comments: true, fk: true, scope: 'pick', tables: ['t1'] } }));
    expect(g.block.map((f) => [f.id, f.msg, f.entityId, f.fix])).toEqual([['GB-RENAME-ORDER', '일: TB 이름 변경이 먼저 필요합니다 — 범위에 포함하세요(TB → TC)', 't1', 'model']]);
  });

  it('[OUT-R02][BH-ddl-041] 임시 이름 _TMP$1~99가 다 쓰이면 차단(테이블 · 컬럼 문구)', () => {
    const taken = Array.from({ length: 99 }, (_, i) => `TB_TMP$${i + 1}`);
    const mk = (a: string, b: string) => ({ entities: [E('t1', '일', a, [A('x', '아이디', 'ID', 'V', 10, { pk: true })]), E('t2', '이', b, [A('y', '아이디', 'ID', 'V', 10, { pk: true })])], relations: [] });
    const g = gateB(input('Oracle', { model: mk('TB', 'TA'), base: mk('TA', 'TB'), takenNames: taken, opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } }));
    expect(g.block.map((f) => f.msg)).toEqual(['테이블 TB: 맞바꾸기에 쓸 임시 이름을 고를 수 없습니다(TB_TMP$1~99가 모두 쓰임) — 이름을 정리한 뒤 다시 만드세요']);
    const cols = (p1: string, p2: string) => ({ entities: [E('t1', '표', 'T1', [A('c1', '가', p1, 'V', 10), A('c2', '나', p2, 'V', 10), ...Array.from({ length: 99 }, (_, i) => A(`k${i}`, `k${i}`, `CA_TMP$${i + 1}`, 'V', 1))])], relations: [] });
    const gc = gateB(input('Oracle', { model: cols('CB', 'CA'), base: cols('CA', 'CB'), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } }));
    expect(gc.block.filter((f) => f.id === 'GB-RENAME-TMP').map((f) => f.msg)).toEqual(['표: 컬럼 CA 맞바꾸기에 쓸 임시 이름을 고를 수 없습니다 — 이름을 정리한 뒤 다시 만드세요']);
  });
});

describe('게이트 B — 경고 · 개수 · 내려받기', () => {
  it('[OUT-R02][BH-ddl-016] 예외 = ‘비표준 · 예외 사유 있음’(고칠 곳 모델) · 조합 가능 · 미등록 = ‘미준수’(고칠 곳 표준)', () => {
    const g = gateB(input('Oracle'));
    expect(g.warn.map((f) => [f.id, f.msg, f.fix])).toEqual([
      ['GB-STD-EXC', '고객.등급코드: 비표준 · 예외 사유 있음', 'model'],
      ['GB-STD-NONCOMP', '주문항목.상품명: 미준수', 'std'],
    ]);
    expect(g.block).toEqual([]);
    expect(g.counts).toEqual({ tables: 3, relations: 4, block: 0, warn: 2 });
  });

  it('[OUT-R02] 차단 0 ↔ 내려받기 가능 — ddl().gate와 gateB()가 같다', () => {
    const ok = input('Oracle');
    expect(gateB(ok)).toEqual(ddl(ok).gate);
    expect(gateBPasses(gateB(ok))).toBe(true);
    const bad = input('Oracle', { model: one([A('c1', '일', '', 'V', 10)]) });
    expect(gateB(bad).counts.block).toBeGreaterThan(0);
    expect(gateBPasses(gateB(bad))).toBe(false);
    expect(gateB(bad)).toEqual(ddl(bad).gate);
  });

  it('[OUT-R02] 규칙 id가 domain GATE_B_RULES에 있고 수준이 맞다', () => {
    const known = new Map(GATE_B_RULES.map((r) => [r.id as string, r.lvl as string]));
    const all = [
      gateB(input('Oracle', { opts: { preset: 'create', comments: true, fk: true, scope: 'sys' } })),
      gateB(input('Oracle')),
      gateB(input('Oracle', { model: one([A('c1', '일', '', null, null)], { phys: '' }) })),
    ].flatMap((g) => [...g.block, ...g.warn]);
    for (const f of all) {
      expect(known.has(f.id), f.id).toBe(true);
      const lvl = known.get(f.id)!;
      if (lvl !== 'policy') expect(f.lvl).toBe(lvl);
    }
  });
});

describe('브라우저 공통', () => {
  it('[OUT-R02] packages/rules/src에 Node 전용 API(node: · Buffer · process · require)가 없다', () => {
    const dir = resolve(__dirname, '../src');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const src = readFileSync(resolve(dir, f), 'utf8');
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/from ['"]node:|\bBuffer\b|\bprocess\.|\brequire\(/);
    }
  });
});
