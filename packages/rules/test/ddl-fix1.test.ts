import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING_TEMPLATE } from '@neodb/domain';
import { ddl, gateB } from '../src/index.js';
import { A, E, base, input, model, type MutModel } from './fixtures/ddl/model.js';

/** T-P2-701 수정 1 — 리뷰(Sol) 막는 지적 TP2701-01 ~ 07 회귀 시험. */
const ALTER = { preset: 'alter' as const, comments: true, fk: true, scope: 'area' as const };
const blockIds = (g: ReturnType<typeof gateB>) => g.block.map((f) => f.id);

describe('[TP2701-01] SQL에 쓰는 모든 식별자 검사', () => {
  it('[OUT-R02][TP2701-01] 스키마 이름에 ; · 공백 · -- · 따옴표가 있으면 차단(GB-IDENT)', () => {
    for (const schema of ['ERP;DROP TABLE X', 'ERP X', 'ERP--', "ERP'", '"ERP"', '']) {
      const g = gateB(input('Oracle', { schema }));
      expect(g.block.filter((f) => f.id === 'GB-IDENT').map((f) => f.msg), schema).toEqual([`스키마: 식별자 ${schema === '' ? '(빈 값)' : schema}을(를) Oracle에서 따옴표 없이 쓸 수 없습니다`]);
    }
    expect(blockIds(gateB(input('PostgreSQL', { schema: 'erp_main' })))).not.toContain('GB-IDENT');
    expect(blockIds(gateB(input('Oracle', { schema: 'TABLE' })))).toContain('GB-RESERVED');
  });

  it('[OUT-R02][TP2701-01] 명명 템플릿으로 만든 PK · FK 이름이 무효 · 예약어면 차단', () => {
    const bad = (naming: typeof DEFAULT_NAMING_TEMPLATE) => gateB(input('Oracle', { naming })).block.filter((f) => f.id === 'GB-IDENT' || f.id === 'GB-RESERVED').map((f) => f.msg);
    expect(bad({ ...DEFAULT_NAMING_TEMPLATE, pk: '%(TableName) PK; --' })).toContain('고객: 식별자 CUSTOMER PK; --을(를) Oracle에서 따옴표 없이 쓸 수 없습니다');
    expect(bad({ ...DEFAULT_NAMING_TEMPLATE, fk: "%(ChildTable)'_FK%(Seq)" })).toContain("주문 → 고객: 식별자 ORD'_FK1을(를) Oracle에서 따옴표 없이 쓸 수 없습니다");
    expect(bad({ ...DEFAULT_NAMING_TEMPLATE, pk: 'TABLE' })).toContain("고객: 물리명 'TABLE'은(는) Oracle 예약어");
    expect(bad(DEFAULT_NAMING_TEMPLATE)).toEqual([]);
  });
});

describe('[TP2701-02] PostgreSQL 문자열 인용', () => {
  it("[OUT-R02][TP2701-02] 역슬래시가 든 주석은 E'' 문자열(\\ · ' 이스케이프) — standard_conforming_strings와 무관, 없으면 일반 ''", () => {
    const m = model();
    m.entities[2]!.attrs[3] = { ...m.entities[2]!.attrs[3]!, desc: "a\\b'c" };
    const t = ddl(input('PostgreSQL', { model: m })).text;
    expect(t).toContain("COMMENT ON COLUMN ERP.CUSTOMER.EMAIL IS E'이메일 — a\\\\b''c';"); // 수정 2(TP2701-R1-02): 작은따옴표는 '' — backslash_quote=off에서도
    expect(t).toContain("COMMENT ON TABLE ERP.CUSTOMER IS '고객 — 고객 기본 정보';");
    // Oracle은 그대로('' 두 번, 역슬래시는 글자)
    expect(ddl(input('Oracle', { model: m })).text).toContain("IS '이메일 — a\\b''c';");
  });
});

describe('[TP2701-03] 지운 이름으로 이름 바꾸기', () => {
  const two = (pairs: Array<[string, string]>): MutModel => ({ entities: pairs.map(([id, phys]) => E(id, id, phys, [A(`${id}a`, '아이디', 'ID', 'V', 10, { pk: true })])), relations: [] });

  it('[OUT-R02][TP2701-03] 직전 확정본의 TB를 지우고 TA를 TB로 바꾸면 차단(DROP 안 냄) · 맞바꾸기 · 연쇄는 허용', () => {
    const g = gateB(input('Oracle', { model: two([['t1', 'TB']]), base: two([['t1', 'TA'], ['t2', 'TB']]), opts: ALTER }));
    expect(g.block.map((f) => [f.id, f.msg])).toEqual([['GB-RENAME-DROPPED', 't1: TB은(는) 지운 테이블의 이름이라 운영 DB에 남아 있습니다 — 그 테이블을 먼저 정리(DROP)하거나 다른 이름을 쓰세요']]);
    expect(blockIds(gateB(input('Oracle', { model: two([['t1', 'TB'], ['t2', 'TA']]), base: two([['t1', 'TA'], ['t2', 'TB']]), opts: ALTER })))).toEqual([]);
    expect(blockIds(gateB(input('Oracle', { model: two([['t1', 'TB'], ['t2', 'TC']]), base: two([['t1', 'TA'], ['t2', 'TB']]), opts: ALTER })))).toEqual([]);
  });

  it('[OUT-R02][TP2701-03] 컬럼도 같다 — 지운 컬럼 이름으로 RENAME COLUMN이면 차단', () => {
    const mk = (cols: Array<[string, string]>): MutModel => ({ entities: [E('t1', '표', 'T1', cols.map(([id, p]) => A(id, id, p, 'V', 10)))], relations: [] });
    const g = gateB(input('Oracle', { model: mk([['c1', 'CB']]), base: mk([['c1', 'CA'], ['c2', 'CB']]), opts: ALTER }));
    expect(g.block.map((f) => [f.id, f.msg])).toEqual([['GB-RENAME-DROPPED', '표: 컬럼 CB은(는) 지운 컬럼의 이름이라 운영 DB에 남아 있습니다 — 그 컬럼을 먼저 정리(DROP)하거나 다른 이름을 쓰세요']]);
    expect(blockIds(gateB(input('Oracle', { model: mk([['c1', 'CB'], ['c2', 'CA']]), base: mk([['c1', 'CA'], ['c2', 'CB']]), opts: ALTER })))).toEqual([]);
  });
});

describe('[TP2701-04] ON DELETE SET NULL', () => {
  it('[OUT-R02][TP2701-04] 자식 FK 컬럼이 NOT NULL · PK이면 SET NULL 차단(DBMS 공통) · NULL 허용이면 통과', () => {
    const m = model();
    m.entities[1]!.attrs[3] = { ...m.entities[1]!.attrs[3]!, nn: true };
    for (const d of ['Oracle', 'PostgreSQL', 'MySQL'] as const) {
      const g = gateB(input(d, { model: m }));
      expect(g.block.map((f) => [f.id, f.msg, f.relId])).toEqual([['GB-FK-SETNULL', '주문항목 → 고객: 삭제 규칙이 ‘NULL로’인데 FK 컬럼 CUST_ID이(가) NOT NULL · PK입니다 — 삭제 규칙이나 컬럼 필수 여부를 고치세요', 'r3']]);
    }
    expect(blockIds(gateB(input('MySQL')))).toEqual([]);
    // FK 끄면 문장이 없으니 점검도 없다
    expect(blockIds(gateB(input('MySQL', { model: m, opts: { preset: 'create', comments: true, fk: false, scope: 'area' } })))).toEqual([]);
  });
});

describe('[TP2701-05] [TP2701-06] 불변식', () => {
  it('[OUT-R02][TP2701-05] modelInvariants의 fk-incomplete는 차단이 아니다 — FK 누락 경고(FK 옵션 · 제외 반영)로만', () => {
    const m = model();
    m.relations[0] = { ...m.relations[0]!, fk: [] };
    const inv = [{ code: 'fk-incomplete', ids: ['r1'], message: '고객의 식별자 중 FK 짝이 없는 것이 있습니다(미완성 FK)' }];
    const g = gateB(input('Oracle', { model: m, invariants: inv }));
    expect(blockIds(g)).toEqual([]);
    expect(g.warn.filter((f) => f.id === 'GB-FK-MISSING')).toHaveLength(1);
    const off = gateB(input('Oracle', { model: m, invariants: inv, opts: { preset: 'create', comments: true, fk: false, scope: 'area' } }));
    expect(off.block.concat(off.warn).some((f) => f.id === 'GB-FK-MISSING' || f.id === 'GB-INVARIANT')).toBe(false);
  });

  it('[OUT-R02][TP2701-06][BH-ddl-016] 불변식 결과가 없으면 컬럼 · 테이블 물리명 중복을 자체 검사(대소문자 무시)', () => {
    const m: MutModel = {
      entities: [
        E('t1', '가', 'T1', [A('c1', '일', 'C1', 'V', 10), A('c2', '이', 'C1', 'V', 10)]),
        E('t2', '나', 'T2', [A('d1', '일', 'D1', 'V', 10)]),
        E('t3', '다', 'T2', [A('f1', '일', 'F1', 'V', 10)]),
      ],
      relations: [],
    };
    const msgs = gateB(input('Oracle', { model: m })).block.filter((f) => f.id === 'GB-INVARIANT').map((f) => f.msg);
    expect(msgs).toEqual(['가: 컬럼명 C1가 두 번 있습니다', '나 · 다: 테이블 물리명이 같은 엔터티가 있습니다']);
    // 불변식 결과를 넘기면(빈 목록 포함) 그것을 쓴다 — 두 번 말하지 않는다
    expect(gateB(input('Oracle', { model: m, invariants: [] })).block.some((f) => f.id === 'GB-INVARIANT')).toBe(false);
  });
});

describe('[TP2701-07] MySQL ALTER 컬럼 주석 보존', () => {
  const alterMy = (o: { comments: boolean; m?: MutModel }) => ddl(input('MySQL', { model: o.m ?? model(), base: base(), opts: { ...ALTER, comments: o.comments } })).text;

  it('[OUT-R02][TP2701-07] 주석 끄고 타입이 바뀌면 MODIFY COLUMN에 확정본 주석을 그대로 둔다', () => {
    expect(alterMy({ comments: false })).toContain("ALTER TABLE ERP.CUSTOMER MODIFY COLUMN GRADE_CD CHAR(2) DEFAULT '01' COMMENT '등급코드';");
    const m = model();
    m.entities[2]!.attrs[2] = { ...m.entities[2]!.attrs[2]!, name: '등급 코드' };
    expect(alterMy({ comments: false, m })).toContain("MODIFY COLUMN GRADE_CD CHAR(2) DEFAULT '01' COMMENT '등급코드';");
    expect(alterMy({ comments: true, m })).toContain("MODIFY COLUMN GRADE_CD CHAR(2) DEFAULT '01' COMMENT '등급 코드';");
  });

  it('[OUT-R02][TP2701-07] 기본값만 바뀌면 ALTER COLUMN SET DEFAULT / DROP DEFAULT(정의 전체를 다시 쓰지 않음)', () => {
    const m = model();
    m.extra!.attrs!.a13 = { def: '1' };
    expect(alterMy({ comments: false, m })).toContain('ALTER TABLE ERP.ORD ALTER COLUMN ORD_AMT SET DEFAULT 1;');
    m.extra!.attrs!.a13 = {};
    const t = alterMy({ comments: true, m });
    expect(t).toContain('ALTER TABLE ERP.ORD ALTER COLUMN ORD_AMT DROP DEFAULT;');
    expect(t).not.toContain('MODIFY COLUMN ORD_AMT');
  });
});
