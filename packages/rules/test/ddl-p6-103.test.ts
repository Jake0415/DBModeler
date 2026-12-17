import { describe, expect, it } from 'vitest';
import { ddl, gateB } from '../src/index.js';
import { A, E, input } from './fixtures/ddl/model.js';

/**
 * T-P6-103 — 규칙 위생.
 * F-425: typeOf 캐시 키(JSON.stringify)에서 NaN · Infinity가 null과 같은 키가 되어, 먼저 처리된 컬럼에 따라 물리 타입 · 길이 진단이 달라지던 문제.
 * 차이가 실제로 나는 자리: 일시(T, 길이 없음 = 0 → TIMESTAMP(0)) · 숫자(N, 소수점 null → (p) / NaN → (p,NaN)).
 */
const pk = A('k', '아이디', 'ID', 'V', 10, { pk: true });
const one = (attrs: ReturnType<typeof A>[]) => input('Oracle', { model: { entities: [E('t', '표', 'T', [pk, ...attrs])], relations: [] } });
const colType = (g: ReturnType<typeof gateB>, attr: string) => g.block.filter((f) => f.id === 'GB-COL-TYPE' && f.msg.includes(attr)).map((f) => f.msg);
const colLine = (txt: string, phys: string) => txt.split('\n').find((l) => l.trimStart().startsWith(`${phys} `)) ?? '';

/** 두 컬럼(a, b)을 단독 · a 뒤 · b 뒤로 넣어도 각 컬럼의 진단과 DDL 줄이 같다 */
function sameEitherOrder(a: ReturnType<typeof A>, b: ReturnType<typeof A>) {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const alone = one([x]);
    const after = one([y, x]);
    expect(colType(gateB(after), x.name), x.name).toEqual(colType(gateB(alone), x.name));
    expect(colLine(ddl(after).text, x.phys), x.phys).toBe(colLine(ddl(alone).text, x.phys));
  }
}

/**
 * F-410: ALTER는 목업(ddl.html) 범위만 문장으로 낸다 — 컬럼 추가 · 이름 · 타입 · 기본값 · 컬럼 주석. NOT NULL · PK/UK · 표 주석 변경 · 새 테이블 FK는
 * 목업에 없어 문장을 만들지 않고, 운영 DB와 어긋나지 않게 **확인 주석**(진단)을 낸다(게이트 B 규칙 · 응답 enum은 그대로).
 */
describe('[F-410] ALTER — 목업 밖 변경은 확인 주석으로', () => {
  const alterIn = (m: Parameters<typeof one>[0] extends never ? never : { entities: ReturnType<typeof E>[]; relations: never[]; extra?: object }, b: typeof m) =>
    input('Oracle', { model: m, base: b, opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } });
  const notes = (txt: string) => txt.split('\n').filter((l) => l.startsWith('-- 확인:'));
  const col = (nn: boolean) => A('c', '이름', 'NM', 'V', 10, { nn });

  it('[F-410] NOT NULL 변경 — 문장 없이 확인 주석 한 줄', () => {
    const r = ddl(alterIn({ entities: [E('t', '표', 'T', [pk, col(true)])], relations: [] }, { entities: [E('t', '표', 'T', [pk, col(false)])], relations: [] }));
    expect(notes(r.text)).toEqual(['-- 확인: T.NM NOT NULL 변경(NULL 허용 → NOT NULL)은 ALTER에 넣지 않았습니다 — 운영 DB에 직접 반영하세요']);
    expect(r.text).not.toMatch(/MODIFY[^\n]*NOT NULL/);
  });

  it('[F-410] PK 변경 · UK 변경 — 확인 주석', () => {
    const now = E('t', '표', 'T', [pk, A('c', '이름', 'NM', 'V', 10, { pk: true })]);
    const was = E('t', '표', 'T', [pk, col(false)]);
    const r = ddl(alterIn({ entities: [now], relations: [], extra: { entities: { t: { uks: [['c']] } } } }, { entities: [was], relations: [] }));
    expect(notes(r.text)).toEqual([
      '-- 확인: T 기본 키 변경(ID → ID, NM)은 ALTER에 넣지 않았습니다 — 운영 DB에 직접 반영하세요',
      '-- 확인: T 고유 키(UK) 변경은 ALTER에 넣지 않았습니다 — 운영 DB에 직접 반영하세요',
    ]);
  });

  it('[F-410] 표 주석 변경 — 주석 포함일 때만 확인 주석(주석 끔이면 없음)', () => {
    const now = { entities: [E('t', '주문표', 'T', [pk])], relations: [] as never[] };
    const was = { entities: [E('t', '표', 'T', [pk])], relations: [] as never[] };
    expect(notes(ddl(alterIn(now, was)).text)).toEqual(['-- 확인: T 테이블 주석 변경은 ALTER에 넣지 않았습니다 — 운영 DB에 직접 반영하세요']);
    expect(notes(ddl({ ...alterIn(now, was), opts: { preset: 'alter', comments: false, fk: true, scope: 'area' } }).text)).toEqual([]);
  });

  it('[F-410] 새 테이블의 FK — ALTER에서는 FK를 내지 않으므로 확인 주석(FK 포함일 때만)', () => {
    const parent = E('p', '부모', 'P', [A('pa', '아이디', 'ID', 'V', 10, { pk: true })]);
    const child = E('c', '자식', 'C', [A('ca', '아이디', 'ID', 'V', 10, { pk: true }), A('cb', '부모', 'PID', 'V', 10)]);
    const rel = { id: 'r1', from: 'p', to: 'c', kind: 'nonid' as const, onDelete: 'restrict' as const, fk: [{ child: 'cb', parent: 'pa' }] };
    const i = input('Oracle', { model: { entities: [parent, child], relations: [rel] }, base: { entities: [parent], relations: [] }, opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } });
    expect(notes(ddl(i).text)).toEqual(['-- 확인: 새 테이블 C의 FK 1개는 ALTER에 넣지 않았습니다 — CREATE 출력에서 FK 문장을 쓰거나 운영 DB에 직접 반영하세요']);
    expect(notes(ddl({ ...i, opts: { ...i.opts, fk: false } }).text)).toEqual([]);
  });

  it('[F-410] 변경이 없으면 확인 주석 없음 · 게이트 B 결과는 그대로(진단은 DDL 주석만)', () => {
    const m = { entities: [E('t', '표', 'T', [pk, col(true)])], relations: [] as never[] };
    expect(notes(ddl(alterIn(m, m)).text)).toEqual([]);
    const ch = alterIn({ entities: [E('t', '표', 'T', [pk, col(true)])], relations: [] }, { entities: [E('t', '표', 'T', [pk, col(false)])], relations: [] });
    expect(gateB(ch)).toEqual(gateB(alterIn(m, m)));
  });
});

describe('[F-425] typeOf 캐시 — NaN · Infinity · null 길이는 서로 다른 키', () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    it(`[F-425] 일시 길이 null ↔ ${String(bad)} — 앞 컬럼에 끌려가지 않는다`, () => {
      sameEitherOrder(A('n', '빈길이', 'NUL_LEN', 'T', null), A('o', '이상길이', 'ODD_LEN', 'T', bad));
    });
    it(`[F-425] 숫자 소수점 null ↔ ${String(bad)} — 앞 컬럼에 끌려가지 않는다`, () => {
      sameEitherOrder(A('n', '빈소수', 'NUL_SC', 'N', 10), A('o', '이상소수', 'ODD_SC', 'N', 10, { scale: bad }));
    });
  }
  it('[F-425] 직접 확인 — 일시 길이 null은 TIMESTAMP(0), NaN은 길이 없음 차단', () => {
    const g = one([A('n', '빈길이', 'NUL_LEN', 'T', null), A('o', '이상길이', 'ODD_LEN', 'T', Number.NaN)]);
    expect(colType(gateB(g), '이상길이')).toHaveLength(1);
    expect(colType(gateB(g), '빈길이')).toHaveLength(0);
  });
});

/**
 * TP6103-03: MySQL은 타입 · 컬럼 주석을 바꿀 때 MODIFY COLUMN으로 정의 전체를 다시 쓴다 — 이때 NULL 허용 여부는 비교본(확정본) 값을 유지한다
 * (F-410: NOT NULL · PK 변경은 확인 주석으로만 — 같은 출력에서 문장으로 바꾸지 않는다).
 */
describe('[TP6103-03] MySQL MODIFY COLUMN — 비교본 NULL 허용 여부 유지', () => {
  type M = { entities: ReturnType<typeof E>[]; relations: never[] };
  const my = (m: M, b: M) => input('MySQL', { model: m, base: b, opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } });
  const tbl = (c: ReturnType<typeof A>): M => ({ entities: [E('t', '표', 'T', [pk, c])], relations: [] });
  const mods = (txt: string) => txt.split('\n').filter((l) => /MODIFY COLUMN/.test(l));
  const notes = (txt: string) => txt.split('\n').filter((l) => l.startsWith('-- 확인:'));

  it('[TP6103-03] 타입 변경 + NULL 허용 → NOT NULL — MODIFY에 새 NOT NULL 없음 · 확인 주석', () => {
    const r = ddl(my(tbl(A('c', '이름', 'NM', 'V', 20, { nn: true })), tbl(A('c', '이름', 'NM', 'V', 10))));
    expect(mods(r.text)).toHaveLength(1);
    expect(mods(r.text)[0]).toMatch(/NM VARCHAR\(20\)/);
    expect(mods(r.text)[0]).not.toMatch(/NOT NULL/);
    expect(notes(r.text)).toEqual(['-- 확인: T.NM NOT NULL 변경(NULL 허용 → NOT NULL)은 ALTER에 넣지 않았습니다 — 운영 DB에 직접 반영하세요']);
  });

  it('[TP6103-03] 타입 변경 + NOT NULL → NULL 허용 — MODIFY가 기존 NOT NULL을 그대로 유지 · 확인 주석', () => {
    const r = ddl(my(tbl(A('c', '이름', 'NM', 'V', 20)), tbl(A('c', '이름', 'NM', 'V', 10, { nn: true }))));
    expect(mods(r.text)).toHaveLength(1);
    expect(mods(r.text)[0]).toMatch(/NM VARCHAR\(20\) NOT NULL/);
    expect(notes(r.text)).toHaveLength(1);
    expect(notes(r.text)[0]).toMatch(/NOT NULL 변경\(NOT NULL → NULL 허용\)/);
  });

  it('[TP6103-03] 컬럼 주석만 변경 + NULL 변경 — MODIFY는 주석만 바꾸고 NULL 허용 여부는 비교본 그대로', () => {
    const r = ddl(my(tbl(A('c', '고객명', 'NM', 'V', 10, { nn: true })), tbl(A('c', '이름', 'NM', 'V', 10))));
    expect(mods(r.text)).toHaveLength(1);
    expect(mods(r.text)[0]).toMatch(/COMMENT '고객명/);
    expect(mods(r.text)[0]).not.toMatch(/NOT NULL/);
    expect(notes(r.text)).toHaveLength(1);
  });

  it('[TP6103-03] 타입 변경 + PK로 바뀜 — MODIFY에 PK 때문에 생기는 NOT NULL도 없음(기본 키 변경은 확인 주석)', () => {
    const r = ddl(my(tbl(A('c', '이름', 'NM', 'V', 20, { pk: true })), tbl(A('c', '이름', 'NM', 'V', 10))));
    expect(mods(r.text)[0]).not.toMatch(/NOT NULL/);
    expect(notes(r.text).some((l) => l.includes('기본 키 변경'))).toBe(true);
  });
});
