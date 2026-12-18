import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckPolicy } from '@neodb/domain';
import { modelCheck, syncDiff, syncSig, type ModelCheckAttr, type ModelCheckEntity, type ModelCheckModel, type ModelCheckRelation, type StdJudgeMap } from '@neodb/rules';
import { mockupModelCheck } from './mockup-model-check.js';

/**
 * T-P2-602a — 확정 신청 재검사 rules.modelCheck(목업 app.js modelCheck 2023줄). 막음 0건이어야 신청(§13.1 ② · §13.3 재계산).
 * 목업 대조: 같은 입력을 목업 원본(mockup-model-check.ts)에 넣은 결과와 items(grp · code · lvl · msg · 순서)가 같아야 한다.
 */

const A = (id: string, name: string, o: Partial<ModelCheckAttr> = {}): ModelCheckAttr => ({
  id, name, phys: o.phys ?? id.toUpperCase(), type: 'V', len: 20, scale: null, pk: false, nn: false, desc: `${name}에 대한 충분한 설명`, ...o,
});
const E = (id: string, name: string, attrs: ModelCheckAttr[], o: Partial<ModelCheckEntity> = {}): ModelCheckEntity => ({
  id, name, phys: o.phys ?? `TB_${id.toUpperCase()}`, desc: `${name} 엔터티의 정의 문장`, ref: null, attrs, ...o,
});
const R = (id: string, from: string, to: string, fk: Array<[string, string]>, o: Partial<ModelCheckRelation> = {}): ModelCheckRelation => ({
  id, from, to, kind: 'nonid', onDelete: 'none', name: '', fk: fk.map(([child, parent]) => ({ child, parent })), ...o,
});

/** 모든 검사를 통과하는 작은 모델 — 부모 고객기본 · 자식 주문내역(FK 고객번호) */
function okModel(): ModelCheckModel {
  return {
    entities: [
      E('cust', '고객기본', [A('c1', '고객번호', { pk: true, nn: true, phys: 'CUST_NO' }), A('c2', '고객명', { phys: 'CUST_NM' })], { phys: 'TB_CUST_M' }),
      E('ord', '주문내역', [A('o1', '주문번호', { pk: true, nn: true, phys: 'ORD_NO' }), A('o2', '고객번호', { phys: 'CUST_NO' })], { phys: 'TB_ORD_D' }),
    ],
    relations: [R('r1', 'cust', 'ord', [['o2', 'c1']])],
  };
}
const okJudge = (m: ModelCheckModel): StdJudgeMap => ({
  attrs: Object.fromEntries(m.entities.flatMap((e) => e.attrs.map((a) => [a.id, { s: 'ok' as const }]))),
  entities: {},
});
const pol = (): CheckPolicy => defaultCheckPolicy();
const codes = (r: { items: Array<{ code: string; lvl: string }> }) => r.items.map((x) => `${x.code}:${x.lvl}`);

describe('rules.modelCheck — 기본', () => {
  it('[ARCH-13.1] 문제 없는 모델은 막음 0 · 경고 0 · stdJudged true · syncBasis none', () => {
    const m = okModel();
    const r = modelCheck(m, { policy: pol(), judge: okJudge(m) });
    expect(r.items).toEqual([]);
    expect(r).toMatchObject({ block: 0, warn: 0, ok: true, stdJudged: true, syncBasis: 'none' });
    expect(r.rules).toEqual({ defEmpty: 'block', defShort: 'warn', minLen: 5 });
  });
});

describe('[M-6] 이름 · 설명(정의) — 모델 입력 규칙', () => {
  it('[M-6] 엔터티 정의 빈칸 = defEmpty(block) · 속성 설명 이름과 같음 · 4자 = defShort(warn)', () => {
    const m = okModel();
    m.entities[0]!.desc = '  ';
    m.entities[0]!.attrs[1]!.desc = '고객 명';
    m.entities[1]!.attrs[0]!.desc = '주문의번호';
    m.entities[1]!.attrs[1]!.desc = '고객번';
    const r = modelCheck(m, { policy: pol(), judge: okJudge(m) });
    expect(r.items.map((x) => [x.grp, x.code, x.lvl, x.ai, x.msg])).toEqual([
      ['name', 'entDef', 'block', null, '정의가 비어 있음'],
      ['name', 'attrDefShort', 'warn', 'c2', '설명이 이름과 같음'],
      ['name', 'attrDefShort', 'warn', 'o2', '설명이 5자 미만'],
    ]);
    expect(r).toMatchObject({ block: 1, warn: 2, ok: false });
  });

  it('[M-6] 정책을 바꾸면(defShort block · minLen 3 · defEmpty warn) 등급과 문구가 따라간다', () => {
    const m = okModel();
    m.entities[0]!.desc = '';
    m.entities[1]!.attrs[1]!.desc = '고객';
    const p = { ...pol(), modelInput: { defEmpty: 'warn' as const, defShort: 'block' as const, minLen: 3 } };
    const r = modelCheck(m, { policy: p, judge: okJudge(m) });
    expect(r.items.map((x) => [x.code, x.lvl, x.msg])).toEqual([
      ['entDef', 'warn', '정의가 비어 있음'],
      ['attrDefShort', 'block', '설명이 3자 미만'],
    ]);
    expect(r.rules).toEqual({ defEmpty: 'warn', defShort: 'block', minLen: 3 });
  });

  it('[M-6] defShort off면 짧은 설명은 말하지 않고, 빈칸은 그대로 막는다', () => {
    const m = okModel();
    m.entities[0]!.attrs[0]!.desc = '';
    m.entities[0]!.attrs[1]!.desc = '짧음';
    const p = { ...pol(), modelInput: { defEmpty: 'block' as const, defShort: 'off' as const, minLen: 5 } };
    expect(codes(modelCheck(m, { policy: p, judge: okJudge(m) }))).toEqual(['attrDef:block']);
  });

  it('[M-6] FK가 아닌데 이름이 같은 속성은 nameDup 경고(FK인 같은 이름은 아님)', () => {
    const m = okModel();
    m.entities[1]!.attrs.push(A('o3', '고객명', { phys: 'CUST_NM' }));
    const r = modelCheck(m, { policy: pol(), judge: okJudge(m) });
    expect(r.items.filter((x) => x.code === 'nameDup').map((x) => [x.e, x.ai, x.lvl, x.msg])).toEqual([
      ['cust', 'c2', 'warn', 'FK가 아닌데 이름이 같음'],
      ['ord', 'o3', 'warn', 'FK가 아닌데 이름이 같음'],
    ]);
  });
});

describe('[ARCH-13.1] 구조 · 불변식', () => {
  it('[ARCH-13.1] 불변식 3종(컬럼 물리명 · 테이블 물리명 대소문자 무시 · 엔터티명) — 늘 block, 목업 문구', () => {
    const m = okModel();
    m.entities[0]!.attrs.push(A('c3', '고객성명', { phys: 'cust_nm' }));
    m.entities.push(E('dup', '고객기본', [A('d1', '번호', { pk: true, nn: true, phys: 'NO' })], { phys: 'tb_cust_m' }));
    m.relations.push(R('r2', 'cust', 'dup', [], { kind: 'mn' }));
    const r = modelCheck(m, { policy: pol(), judge: okJudge(m) });
    const inv = r.items.filter((x) => ['dupCol', 'dupTable', 'dupEnt'].includes(x.code));
    expect(inv.map((x) => [x.code, x.lvl, x.e, x.ai, x.msg])).toEqual([
      ['dupCol', 'block', 'cust', 'c3', '컬럼 물리명 cust_nm — ‘고객명’(CUST_NM)과 같음(대소문자 무시)'],
      ['dupTable', 'block', 'dup', null, '테이블 물리명 tb_cust_m — ‘고객기본’과 같음(대소문자 무시)'],
      ['dupEnt', 'block', 'dup', null, '같은 이름의 엔터티가 이 영역에 또 있음'],
    ]);
  });

  it('[ARCH-13.1] 지운 항목(del 표시)은 검사하지 않는다 — 지운 중복 엔터티 · 지운 빈 설명 속성 · 지운 관계', () => {
    const m = okModel();
    const del = { at: '2026-12-08T00:00:00Z', by: 'u', grp: 'g' };
    m.entities.push(E('gone', '고객기본', [A('g1', '번호', { desc: '' })], { phys: 'TB_CUST_M', del }));
    m.entities[0]!.attrs.push(A('c9', '지운속성', { desc: '', phys: 'CUST_NM', del }));
    m.relations.push(R('rx', 'cust', 'gone', [], { del }));
    const r = modelCheck(m, { policy: pol(), judge: okJudge(m) });
    expect(r.items).toEqual([]);
  });

  it('[ARCH-13.1] 참조 엔터티(다른 영역 사본)는 항목을 만들지 않고 불변식에서도 빠진다', () => {
    const m = okModel();
    m.entities.push(E('refc', '고객기본', [A('x1', '번호', { desc: '' })], { phys: 'TB_CUST_M', ref: { area: 'other', id: 'cust' } }));
    const r = modelCheck(m, { policy: pol(), judge: okJudge(m) });
    expect(r.items).toEqual([]);
  });

  it('[ARCH-13.1] PK 없음 · PK 필수 꺼짐 · 관계 없음 · 미매핑/타입 미정 · FK 누락 · FK 타입 다름 · M:N', () => {
    const m: ModelCheckModel = {
      entities: [
        E('p', '부모기본', [A('p1', '부모번호', { pk: true, nn: false, phys: 'PRNT_NO', type: 'N', len: 10 })], { phys: 'TB_P_M' }),
        E('c', '자식내역', [A('c1', '자식번호', { pk: true, nn: true, phys: 'CHLD_NO' }), A('c2', '부모번호', { phys: 'PRNT_NO', type: 'V', len: 10 }), A('c3', '메모내용', { phys: '', type: null })], { phys: 'TB_C_D' }),
        E('n', '혼자정보', [A('n1', '이름명', { phys: 'NM' })], { phys: 'TB_N_I' }),
        E('q', '다른내역', [A('q1', '다른번호', { pk: true, nn: true, phys: 'OTHR_NO' })], { phys: 'TB_Q_D' }),
      ],
      relations: [R('r1', 'p', 'c', [['c2', 'p1']]), R('r2', 'q', 'c', [], { name: '역할' }), R('r3', 'p', 'q', [], { kind: 'mn' })],
    };
    const r = modelCheck(m, { policy: pol(), judge: okJudge(m) });
    expect(r.items.map((x) => [x.code, x.lvl, x.e, x.ai, x.msg])).toEqual([
      ['pkNn', 'block', 'p', 'p1', 'PK인데 필수(NOT NULL)가 꺼져 있음'],
      ['phys', 'warn', 'c', 'c3', '미매핑(물리명 없음) · 타입 미정'],
      ['noPk', 'block', 'n', null, 'PK 지정 필요'],
      ['noRel', 'warn', 'n', null, '다른 엔터티와 관계 없음'],
      ['fkMiss', 'block', 'c', null, '다른내역 → 자식내역 (역할) — FK 컬럼 없음'],
      ['fkType', 'warn', 'c', 'c2', 'V(10) — 부모 키 부모기본.부모번호는 N(10)'],
      ['mn', 'warn', 'p', null, '부모기본 ↔ 다른내역 — 교차 엔터티 필요'],
    ]);
    expect(r.items.find((x) => x.code === 'fkMiss')!.rel).toBe('r2');
  });
});

describe('표준(std) — 판정 맵', () => {
  const stdModel = (): ModelCheckModel => ({
    entities: [
      E('e1', '고객기본', [
        A('a1', '고객번호', { pk: true, nn: true, phys: 'CUST_NO' }),
        A('a2', '고객등급코드', { phys: 'CUST_GRD_CD' }),
        A('a3', '수령자명', { phys: 'RCPNT_NM' }),
        A('a4', '임시값', { phys: 'VAL_TMP' }),
        A('a5', '가입일자', { phys: 'JOIN_DT', type: 'XT' }),
        A('a6', '삭제된용어', { phys: 'DEL_TERM' }),
        A('a7', '규칙위반', { phys: 'bad name' }),
        A('a8', '모르는것', { phys: 'UNKN' }),
      ], { phys: 'TB_CUST_M' }),
      E('e2', '주문', [A('b1', '주문번호', { pk: true, nn: true, phys: 'ORD_NO' })], { phys: '' }),
      E('e3', '배송기본', [A('d1', '배송번호', { pk: true, nn: true, phys: 'DLV_NO' })], { phys: '' }),
      E('e4', '이상한테이블기본', [A('f1', '번호', { pk: true, nn: true, phys: 'NO' })], { phys: 'tb bad' }),
    ],
    relations: [R('r1', 'e1', 'e2', [], { kind: 'mn' }), R('r2', 'e3', 'e4', [], { kind: 'mn' })],
  });
  const judge: StdJudgeMap = {
    attrs: {
      a1: { s: 'ok' }, a2: { s: 'comb' }, a3: { s: 'unreg', cand: '수령자' }, a4: { s: 'unreg' }, a5: { s: 'ok', xt: '전용 타입' },
      a6: { s: 'ok', gone: true }, a7: { s: 'ok' }, a8: { s: 'unreg' }, b1: { s: 'ok' }, d1: { s: 'ok' }, f1: { s: 'ok' },
    },
    entities: { e3: { req: true } },
  };

  it('[ARCH-13.3] judge가 있으면 entPhys · entRule · attrStd · attrGone · attrRule(block) · xtype(warn) — 비대상 규칙(*_TMP)은 attrStd 아님', () => {
    const r = modelCheck(stdModel(), { policy: pol(), judge });
    expect(r.stdJudged).toBe(true);
    expect(r.items.filter((x) => x.grp === 'std').map((x) => [x.code, x.lvl, x.e, x.ai, x.msg])).toEqual([
      ['attrStd', 'block', 'e1', 'a2', '조합 가능 — 용어 신청'],
      ['attrStd', 'block', 'e1', 'a3', '단어 ‘수령자’ 승인 대기'],
      ['xtype', 'warn', 'e1', 'a5', '전용 타입 · XT(20) — 위반 아님 · 검수 보고서에서 따로 셈'],
      ['attrGone', 'block', 'e1', 'a6', '표준 연결 끊김 — 사전에서 삭제된 용어 ‘삭제된용어’ · 다른 용어로 다시 연결하거나 예외로'],
      ['attrRule', 'block', 'e1', 'a7', '컬럼명(물리)에 공백이 있음(검수 기준 v3)'],
      ['attrStd', 'block', 'e1', 'a8', '미등록 단어'],
      ['entPhys', 'block', 'e2', null, '엔터티 용어 미정'],
      ['entPhys', 'block', 'e3', null, '엔터티 용어 신청 중'],
      ['entRule', 'block', 'e4', null, '테이블명(물리)에 공백이 있음(검수 기준 v3)'],
    ]);
  });

  it('[ARCH-13.3] judge가 없으면 std 항목 0건 · stdJudged false(호출자가 막을지 정한다)', () => {
    const r = modelCheck(stdModel(), { policy: pol() });
    expect(r.stdJudged).toBe(false);
    expect(r.items.filter((x) => x.grp === 'std')).toEqual([]);
  });

  it('[ARCH-13.3] 목업 대조 — std 묶음까지 같은 items', () => {
    const m = stdModel();
    expect(modelCheck(m, { policy: pol(), judge }).items).toEqual(mockupModelCheck(m, { policy: pol(), judge }).items);
  });
});

describe('논리 · 물리 동기화(sync)', () => {
  it('[ARCH-13.1] phys 없음 → sync 0건 · syncBasis none / 같음 → 0건 · syncBasis phys', () => {
    const m = okModel();
    expect(modelCheck(m, { policy: pol(), judge: okJudge(m), phys: null })).toMatchObject({ syncBasis: 'none' });
    const same = modelCheck(m, { policy: pol(), judge: okJudge(m), phys: okModel() });
    expect(same.syncBasis).toBe('phys');
    expect(same.items).toEqual([]);
  });

  it('[ARCH-13.1] 속성 타입 바뀜 · 속성 추가 · 엔터티 이름 · 관계 삭제 — 신청(editing false)은 block, 편집 중은 warn', () => {
    const phys = okModel();
    const m = okModel();
    m.entities[0]!.attrs[1]!.len = 50;
    m.entities[0]!.attrs.push(A('c3', '고객주소', { phys: 'CUST_ADDR' }));
    m.entities[1]!.name = '주문기본';
    m.relations = [];
    const sub = modelCheck(m, { policy: pol(), judge: okJudge(m), phys });
    const sync = sub.items.filter((x) => x.grp === 'sync');
    expect(sync.map((x) => [x.lvl, x.sync, x.e, x.ai, x.msg])).toEqual([
      ['block', 'A:cust:c2', 'cust', 'c2', '타입 V(20) → V(50) — 물리에 반영 대기'],
      ['block', 'E:ord', 'ord', null, '엔터티명 주문내역 → 주문기본 — 물리에 반영 대기'],
      ['block', 'A:ord:o2', 'ord', 'o2', 'FK · FK 짝 변경 — 물리에 반영 대기'],
      ['block', 'R:r1', 'ord', null, '관계 고객기본 → 주문내역 삭제 — 물리에 반영 대기'],
      ['block', 'A:cust:c3', 'cust', 'c3', '속성 추가 — 물리에 반영 대기'],
    ]);
    const edit = modelCheck(m, { policy: pol(), judge: okJudge(m), phys, editing: true });
    expect(edit.items.filter((x) => x.grp === 'sync').every((x) => x.lvl === 'warn')).toBe(true);
    expect(edit.items.filter((x) => x.grp === 'sync').length).toBe(sync.length);
  });

  it('[ARCH-13.1] 목업 대조 — sync 묶음(편집 중 · 신청)까지 같은 items · 순서', () => {
    const phys = okModel();
    const m = okModel();
    m.entities[0]!.attrs[1]!.len = 50;
    m.entities[0]!.attrs[1]!.nn = true;
    m.entities[0]!.attrs.push(A('c3', '고객주소', { phys: 'CUST_ADDR' }));
    m.entities[1]!.name = '주문기본';
    m.entities[1]!.phys = 'TB_ORDER_M';
    m.relations[0]!.onDelete = 'cascade';
    m.extra = { attrs: { c1: { def: '0' } }, entities: { cust: { uks: [['c2']] } } };
    for (const editing of [false, true]) {
      expect(modelCheck(m, { policy: pol(), judge: okJudge(m), phys, editing }).items).toEqual(mockupModelCheck(m, { policy: pol(), judge: okJudge(m), phys, editing }).items);
    }
  });
});

describe('[M-6] 목업 대조 — 같은 입력 → 같은 items(순서까지)', () => {
  it('[M-6] 이름 · 구조 · 불변식이 섞인 모델', () => {
    const m = okModel();
    m.entities[0]!.desc = '고객기본';
    m.entities[0]!.attrs[1]!.desc = '';
    m.entities[1]!.attrs.push(A('o3', '고객명', { phys: 'cust_nm', desc: '짧다' }), A('o4', '비고', { phys: 'ord_no', type: null }));
    m.entities.push(E('solo', '혼자정보', [A('s1', '이름', { phys: '' })], { phys: 'tb_cust_m' }));
    m.relations.push(R('r9', 'solo', 'ord', []));
    const p = pol();
    expect(modelCheck(m, { policy: p, judge: okJudge(m) }).items).toEqual(mockupModelCheck(m, { policy: p, judge: okJudge(m) }).items);
    const p2 = { ...p, modelInput: { defEmpty: 'warn' as const, defShort: 'block' as const, minLen: 3 } };
    expect(modelCheck(m, { policy: p2, judge: okJudge(m) }).items).toEqual(mockupModelCheck(m, { policy: p2, judge: okJudge(m) }).items);
  });
});

describe('[ARCH-13.1] model-doc modelInvariants와 같은 답(골든)', async () => {
  const { modelInvariants } = await import('@neodb/model-doc');
  const snap = (m: ModelCheckModel) => ({
    entities: m.entities.filter((e) => !e.del && !e.ref).map((e) => ({
      id: e.id, name: e.name, phys: e.phys, desc: e.desc, ref: null, imp: null,
      attrs: e.attrs.filter((a) => !a.del).map((a) => ({ id: a.id, name: a.name, phys: a.phys, type: a.type, len: a.len, scale: a.scale, pk: a.pk, nn: a.nn, dom: null, desc: a.desc, imp: null })),
    })),
    relations: [], views: [], memos: [],
  });
  const cases: Array<[string, ModelCheckModel]> = [];
  const m1 = okModel();
  m1.entities[0]!.attrs.push(A('c3', '고객성명', { phys: 'cust_nm' }), A('c4', '고객별명', { phys: 'Cust_Nm' }));
  m1.entities.push(E('d1', '고객기본', [A('x1', '번호', { pk: true, nn: true, phys: 'NO' })], { phys: 'tb_cust_m' }), E('d2', '주문내역', [], { phys: 'TB_ORD_D' }));
  cases.push(['중복 섞임', m1], ['문제 없음', okModel()]);
  it.each(cases)('[ARCH-13.1] %s — dupCol · dupTable · dupEnt 대상 = model-doc 묶음의 두 번째부터', (_n, m) => {
    const mine = modelCheck(m, { policy: pol(), judge: okJudge(m) }).items;
    const ids = (code: string) => mine.filter((x) => x.code === code).map((x) => x.ai ?? x.e);
    const doc = modelInvariants(snap(m) as never);
    const later = (code: string) => doc.filter((v) => v.code === code).flatMap((v) => v.ids.slice(1));
    expect(ids('dupCol')).toEqual(later('attr-phys-dup'));
    expect(ids('dupTable')).toEqual(later('entity-phys-dup'));
    expect(ids('dupEnt')).toEqual(later('entity-name-dup'));
  });
});

describe('syncSig 기본값 — F-1137(같은 속성 id가 두 엔터티에 있을 때 기본값이 섞이지 않음 · ddl defOf와 같은 규칙)', () => {
  const sigDef = (sig: Record<string, string>, key: string) => (JSON.parse(sig[key]!) as unknown[])[9];
  /** 두 엔터티가 같은 속성 id 'st'를 쓰고 기본값이 다르다. extra는 속성 id 열쇠라 한 값만 담는다 */
  const twin = (d1: string | undefined, d2: string | undefined): ModelCheckModel => ({
    entities: [
      E('e1', '사원', [A('st', '상태', { phys: 'ST_CD', ...(d1 === undefined ? {} : { defaultValue: d1 }) })]),
      E('e2', '부서', [A('st', '상태', { phys: 'ST_CD', ...(d2 === undefined ? {} : { defaultValue: d2 }) })]),
    ],
    relations: [],
    extra: { attrs: { st: { def: "'Z'" } } },
  });

  it('F-1137 — 각 엔터티 속성의 defaultValue를 extra def보다 먼저 쓴다', () => {
    const sig = syncSig(twin("'Y'", "'N'"));
    expect(sigDef(sig, 'A:e1:st')).toBe("'Y'");
    expect(sigDef(sig, 'A:e2:st')).toBe("'N'");
  });

  it('F-1137 — defaultValue가 없는 속성만 extra def로 돌아간다', () => {
    const sig = syncSig(twin("'Y'", undefined));
    expect(sigDef(sig, 'A:e1:st')).toBe("'Y'");
    expect(sigDef(sig, 'A:e2:st')).toBe("'Z'");
    expect(sigDef(syncSig({ ...twin(undefined, undefined), extra: {} }), 'A:e1:st')).toBe('');
  });

  it('F-1137 — 한 엔터티의 기본값만 바꾸면 syncDiff는 그 엔터티 속성 하나만 변경으로', () => {
    const d = syncDiff(twin("'Y'", "'Y'"), twin("'N'", "'Y'"));
    expect(d.map((x) => [x.key, x.op])).toEqual([['A:e1:st', 'chg']]);
  });
});
