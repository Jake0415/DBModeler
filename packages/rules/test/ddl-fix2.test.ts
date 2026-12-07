import { describe, expect, it } from 'vitest';
import { DBMS_LIST } from '@neodb/domain';
import { ddl, gateB } from '../src/index.js';
import { A, E, input, model, type MutModel } from './fixtures/ddl/model.js';

/** T-P2-701 수정 2 — 재리뷰 1(Sol) 막는 지적 TP2701-R1-01 ~ 04 회귀 시험. */
const PICK_ORD = { preset: 'create' as const, comments: true, fk: true, scope: 'pick' as const, tables: ['e1'] };
const msgs = (g: ReturnType<typeof gateB>, id: string) => g.block.filter((f) => f.id === id).map((f) => f.msg);

describe('[TP2701-R1-01] 범위 밖 부모 테이블 · 부모 PK 컬럼 식별자', () => {
  it('[OUT-R02][TP2701-R1-01] 선택 테이블 FK의 범위 밖 부모 물리명이 X;DROP · 공백 · 예약어면 차단', () => {
    for (const [phys, id, msg] of [
      ['X;DROP', 'GB-IDENT', '주문 → 고객: 식별자 X;DROP을(를) Oracle에서 따옴표 없이 쓸 수 없습니다'],
      ['CUST OMER', 'GB-IDENT', '주문 → 고객: 식별자 CUST OMER을(를) Oracle에서 따옴표 없이 쓸 수 없습니다'],
      ['TABLE', 'GB-RESERVED', "주문 → 고객: 물리명 'TABLE'은(는) Oracle 예약어"],
    ] as const) {
      const m = model();
      m.entities[2] = { ...m.entities[2]!, phys };
      const g = gateB(input('Oracle', { model: m, opts: PICK_ORD }));
      expect(msgs(g, id), phys).toContain(msg);
    }
  });

  it('[OUT-R02][TP2701-R1-01] 범위 밖 부모의 PK 컬럼 물리명도 같은 검사 · 정상이면 차단 없음', () => {
    const m = model();
    m.entities[2]!.attrs[0] = { ...m.entities[2]!.attrs[0]!, phys: 'ID;--' };
    expect(msgs(gateB(input('Oracle', { model: m, opts: PICK_ORD })), 'GB-IDENT')).toContain('주문 → 고객: 식별자 ID;--을(를) Oracle에서 따옴표 없이 쓸 수 없습니다');
    expect(gateB(input('Oracle', { opts: PICK_ORD })).block).toEqual([]);
  });
});

describe('[TP2701-R1-02] PostgreSQL E 문자열', () => {
  it("[OUT-R02][TP2701-R1-02] E'' 안에서 역슬래시는 \\\\, 작은따옴표는 '' — backslash_quote=off에서도 받는다", () => {
    const m = model();
    m.entities[2]!.attrs[3] = { ...m.entities[2]!.attrs[3]!, desc: "경로 C:\\tmp 의 '파일'" };
    const t = ddl(input('PostgreSQL', { model: m })).text;
    expect(t).toContain("COMMENT ON COLUMN ERP.CUSTOMER.EMAIL IS E'이메일 — 경로 C:\\\\tmp 의 ''파일''';");
    expect(t).not.toContain("\\'");
  });
});

describe('[TP2701-R1-03] 점유자의 이름 변경이 이번 출력에 있어야 한다', () => {
  const two = (pairs: Array<[string, string]>): MutModel => ({ entities: pairs.map(([id, phys]) => E(id, id, phys, [A(`${id}a`, '아이디', 'ID', 'V', 10, { pk: true })])), relations: [] });

  it('[OUT-R02][TP2701-R1-03] 테이블 — 기존 TB의 이름을 비우는 RENAME이 출력에 없으면(범위 밖 · 새 이름 없음) GB-RENAME-ORDER 차단', () => {
    const opts = { preset: 'alter' as const, comments: true, fk: true, scope: 'pick' as const, tables: ['t1'] };
    const g = gateB(input('Oracle', { model: two([['t1', 'TB'], ['t2', '']]), base: two([['t1', 'TA'], ['t2', 'TB']]), opts }));
    expect(g.block.map((f) => [f.id, f.msg])).toEqual([['GB-RENAME-ORDER', 't1: TB 이름 변경이 먼저 필요합니다 — 범위에 포함하세요(TB → —)']]);
    // 범위 밖 점유자의 이름 변경(TB → TC) — 이전처럼 범위에 포함하라는 차단
    expect(msgs(gateB(input('Oracle', { model: two([['t1', 'TB'], ['t2', 'TC']]), base: two([['t1', 'TA'], ['t2', 'TB']]), opts })), 'GB-RENAME-ORDER')).toEqual(['t1: TB 이름 변경이 먼저 필요합니다 — 범위에 포함하세요(TB → TC)']);
    // 둘 다 범위 안이면 출력에 포함되니 통과
    expect(gateB(input('Oracle', { model: two([['t1', 'TB'], ['t2', 'TC']]), base: two([['t1', 'TA'], ['t2', 'TB']]), opts: { ...opts, tables: ['t1', 't2'] } })).block).toEqual([]);
  });

  it('[OUT-R02][TP2701-R1-03] 컬럼 — 기존 컬럼 CB의 이름 변경이 출력에 없으면 차단', () => {
    const mk = (cols: Array<[string, string]>): MutModel => ({ entities: [E('t1', '표', 'T1', cols.map(([id, p]) => A(id, id, p, 'V', 10)))], relations: [] });
    const opts = { preset: 'alter' as const, comments: true, fk: true, scope: 'area' as const };
    const g = gateB(input('Oracle', { model: mk([['c1', 'CB'], ['c2', '']]), base: mk([['c1', 'CA'], ['c2', 'CB']]), opts }));
    expect(msgs(g, 'GB-RENAME-ORDER')).toEqual(['표: 컬럼 CB을(를) 쓰는 기존 컬럼의 이름 변경(CB → —)이 이번 출력에 없습니다 — 그 컬럼 이름을 먼저 정리하세요']);
  });
});

describe('[TP2701-R1-04] DBMS 문서 기준 식별자 규칙 · 바이트 길이', () => {
  it('[OUT-R02][TP2701-R1-04] 한글 스키마(업무)는 4종 모두 통과 · 주입 문자는 계속 차단', () => {
    for (const d of DBMS_LIST) {
      expect(gateB(input(d, { schema: '업무' })).block, d).toEqual([]);
      expect(ddl(input(d, { schema: '업무' })).text, d).toContain('CREATE TABLE 업무.CUSTOMER (');
      for (const bad of ['업무;', '업 무', "업무'"]) expect(msgs(gateB(input(d, { schema: bad })), 'GB-IDENT'), `${d} ${bad}`).toHaveLength(1);
    }
    expect(gateB(input('PostgreSQL', { schema: '_업무$1' })).block).toEqual([]);
  });

  it('[OUT-R02][TP2701-R1-04] 길이는 바이트 — PostgreSQL 63바이트(한글 21자 = 63 통과, 22자 = 66 차단) · Oracle 30바이트 · MySQL은 글자 64', () => {
    expect(gateB(input('PostgreSQL', { schema: '가'.repeat(21) })).block).toEqual([]);
    expect(msgs(gateB(input('PostgreSQL', { schema: '가'.repeat(22) })), 'GB-NAME-LEN')).toEqual([`스키마: 이름 ${'가'.repeat(22)} 66바이트 — PostgreSQL 상한 63바이트를 넘습니다`]);
    expect(msgs(gateB(input('Oracle', { schema: '가'.repeat(11) })), 'GB-NAME-LEN')).toHaveLength(1);
    expect(gateB(input('MySQL', { schema: '가'.repeat(30) })).block).toEqual([]);
  });
});
