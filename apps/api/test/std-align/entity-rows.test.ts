import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { alignActions, alignChanges, judgeCounts, type ModelCheckModel, type StdAlignTerm, type StdJudgeRow } from '@neodb/rules';
import { applyChanges, judgeRowsNow, listRowOf, ruleOf, type ProjRow } from '../../src/std-align/std-align-calc.js';
// 같은 판정을 worker 투영(목록 · 머리 건수)과 견준다 — 두 앱이 다른 답을 내면 이 시험이 실패한다(TPG6F11-05)
import { computeJudge } from '../../../worker/src/judge/build.js';

/*
 * T-P3-014b(F-711) — 테이블명이 있는 엔터티의 판정(MD-54)을 rules stdJudge 한 곳이 낸다: 목록 · 건수 · 미리보기 · 적용이 같은 행.
 */
const ent = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, desc: '', ref: null, attrs: [], ...o });
const MODEL = {
  entities: [
    ent('x1', '고객기본', 'KOGAEK_M'), ent('x2', '고객기본', 'CUST_D'), ent('x3', '고객기본', 'cust_m'), ent('x5', '뷁쀍', 'G16N_X_M'), ent('x6', '이름없는표', ''),
    ent('gone', '지운표', 'TB_GONE', { del: { at: 'x' } }), ent('refd', '참조표', 'TB_REF', { ref: { area: 'a', id: 'b' } }),
    ent('x7', '연결표', 'ORD_M'), ent('x8', '옛용어표', 'OLD_M'), ent('x9', '예외표', 'EXC_M'),
  ],
  relations: [],
  extra: { entities: { x7: { term: 'ET7' }, x9: { ex: true, exReason: '외부 규격' } } },
} as unknown as ModelCheckModel;
const ET = (id: string, name: string, abbr: string, status: 'active' | 'retired' = 'active'): CheckDictEntry => ({ id, kind: 'entity-term', name, abbr, ver: 1, status });
const ENTRIES: CheckDictEntry[] = [ET('ET9', '고객기본', 'CUST_M'), ET('ET7', '주문기본', 'ORD_D'), ET('ET8', '옛용어표', 'OLD_M', 'retired')];
const TERMS: StdAlignTerm[] = ENTRIES.map((e) => ({ id: e.id, kind: 'entity-term', name: e.name, abbr: e.abbr ?? '', domainId: null, ver: e.ver, status: e.status as StdAlignTerm['status'] }));
const INPUT = { dict: { entries: ENTRIES, open: [] }, docs: {}, terms: TERMS };
const policy = defaultCheckPolicy();
const rows = judgeRowsNow(MODEL, INPUT, { policy });
const entRow = (rs: readonly StdJudgeRow[], id: string) => rs.find((r) => r.entRow && r.e === id);

describe('[F-711][MD-54] 표준 맞추기 — 테이블명이 있는 엔터티 행', () => {
  it('[TPG6F11-05] 판정 행 — 미지정 · 물리명 다름 · 접미 다름 · 예외, 같은 물리명 · 지운 · 참조 엔터티는 행 없음', () => {
    // x1 · x2 — 물리명 ≠ 테이블명이지만 사전에 같은 이름 사용 중 엔터티 용어(고객기본)가 있어 목업 app.js 1899 ~ 1901 순서대로 ‘사전에 있음’(T-HAVE — G6F4-02).
    // x7 — 연결 용어(주문기본)와 물리명이 다르고 같은 이름(연결표) 용어 · 신청이 없어 검수 기준 위반 그대로
    expect(rows.map((r) => [r.e, r.st, r.reason ?? null]).sort()).toEqual([
      ['x1', 'okapply', null], ['x2', 'okapply', null], ['x5', 'comb', 'entity_term_unset'], ['x6', 'comb', 'entity_term_unset'],
      ['x7', 'rule', 'class_suffix_mismatch'], ['x8', 'comb', 'entity_term_unset'], ['x9', 'ex', null],
    ]);
  });

  it('[TPG6F11-05] worker 투영(목록 · 머리 건수)과 같은 수 — 엔터티를 두 번 세지 않는다', () => {
    const w = computeJudge({ source: { model: MODEL, systemCode: 'ERP' }, input: { dict: INPUT.dict, opts: { policy, docs: {}, entityTerms: TERMS }, terms: TERMS } } as never);
    const now = judgeCounts(rows);
    expect(w.counts).toEqual(now);
    expect(now.total).toBe(7);
    expect(now.total).toBe(w.rows.entities.filter((e) => e.st !== null).length);
  });

  it('미리보기 — 물리명이 다른 · 용어가 없는 엔터티의 예외로 표시가 계산되고, 반영 뒤 다시 판정하면 예외가 된다', () => {
    expect(alignActions(entRow(rows, 'x1')!, MODEL)).toContain('keep_ex');
    // x1은 사전에 있음(T-HAVE — G6F4-02)이라 용어 적용도 고를 수 있지만 여기서는 예외로
    const ch = alignChanges(rows, MODEL, { terms: TERMS, domainTypes: {} }, [{ itemId: 'x1', kind: 'entity', action: 'keep_ex', why: '옛 이름' }, { itemId: 'x5', kind: 'entity', action: 'keep_ex', why: '외부 규격' }]);
    expect(ch.map((c) => [c.itemId, c.skip ?? null])).toEqual([['x1', null], ['x5', null]]);
    const after = judgeRowsNow(applyChanges(MODEL, ch), INPUT, { policy });
    expect([entRow(after, 'x1')!.st, entRow(after, 'x5')!.st]).toEqual(['ex', 'ex']);
    // x1은 ‘사전에 있음’(G6F4-02 — 남는 미준수 left에 세지 않는 상태)이라 예외로 바꿔도 left는 x5 한 건만 준다
    expect(judgeCounts(rows).okapply).toBe(2);
    expect(judgeCounts(after).left).toBe(judgeCounts(rows).left - 1);
  });

  it('[F-951][F-637] 목록 행 rule — 속성은 어긴 검수 기준, 엔터티는 테이블명 사유, 비대상 규칙은 이름만, 그 밖은 null', () => {
    const row = (o: Partial<ProjRow>): ProjRow => ({ kind: 'attr', itemId: 'a', entityId: 'e', entityName: '고객', name: '고객번호', phys: 'ROWID', t: null, len: null, scale: null, domainId: null, termId: null, st: 'rule', code: 'P-RULE', reason: null, cand: null, s: 'ok', gone: false, xt: null, ...o });
    const r = ruleOf(row({}), policy, 'Oracle')!;
    expect(r.name).not.toBe('');
    expect(r.msg).toContain('ROWID');
    expect(ruleOf(row({}), policy, 'PostgreSQL')).toBeNull();
    expect(ruleOf(row({ kind: 'entity', phys: 'CUST_D', reason: 'class_suffix_mismatch' }), policy, 'Oracle')).toEqual({ name: '분류어 접미 불일치', msg: '분류어 접미 불일치' });
    expect(ruleOf(row({ st: 'na', code: 'X-NA-RULE', name: '등록일시', phys: 'REG_DT' }), policy, 'Oracle')).toEqual({ name: 'REG_DT', msg: '' });
    expect(ruleOf(row({ st: 'comb', code: 'T-COMB' }), policy, 'Oracle')).toBeNull();
    expect(listRowOf(row({}), null, undefined, { docId: 'D-1', rule: r })).toMatchObject({ docId: 'D-1', candSt: null, rule: r });
    expect(listRowOf(row({ code: 'T-COMB', st: 'comb' }), null)).toMatchObject({ docId: null, candSt: null, rule: null });
  });
});
