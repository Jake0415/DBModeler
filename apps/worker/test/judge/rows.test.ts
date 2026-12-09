import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, stdReasonOf, type CheckDictEntry } from '@neodb/domain';
import { judgeInputSigs, stdJudge, type ModelCheckModel, type StdAlignTerm } from '@neodb/rules';
import { countsWithEntities, projectRows } from '../../src/judge/rows.js';
import { computeJudge } from '../../src/judge/build.js';
import { judgeCounts } from '@neodb/rules';
import { mergeExtra, modelOfSnapshot, openItemOf } from '../../src/judge/context.js';
import { addEntity, createDoc, setAttrStd, setEntityStd, toDdlExtra, toSnapshot } from '@neodb/model-doc';

const attr = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '', ...o });
const MODEL = {
  entities: [
    { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', ref: null, attrs: [
      attr('a1', '고객번호', 'CUST_NO', { type: 'N', len: 10, scale: 0 }),
      attr('a2', '고객이름', 'CUST_NM'),
      attr('a3', '모름칸', 'UNK'),
      attr('a4', '지운칸', 'DEL', { del: { at: 'x' } }),
      attr('a6', '예외칸', 'EXC'),
    ] },
    { id: 'e2', name: '주문', phys: '', desc: '', ref: null, attrs: [attr('a5', '등록일시', 'REG_DT')] },
    { id: 'r1', name: '참조표', phys: 'TB_REF', desc: '', ref: { area: 'x', id: 'y' }, attrs: [attr('ra', '참조칸', 'R')] },
    { id: 'd1', name: '지운표', phys: 'TB_DEL', desc: '', ref: null, del: { at: 'x' }, attrs: [] },
  ],
  relations: [],
  extra: { attrs: { a6: { s: 'ex', exReason: '외부 규격' } } },
} as unknown as ModelCheckModel;
const w = (id: string, name: string, abbr: string): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active' });
const DICT = { entries: [w('W1', '고객', 'CUST'), w('W2', '번호', 'NO'), w('W3', '이름', 'NM'), { id: 'T1', kind: 'term' as const, name: '고객번호', abbr: 'CUST_NO', ver: 1, status: 'active' as const }] };
const TERMS: StdAlignTerm[] = [{ id: 'T1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainId: 'D1', codeId: null, ver: 1, status: 'active' }];

describe('[ARCH-13.3] 판정 행 → 투영 행(attr_idx · entity_idx 칸)', () => {
  const rows = stdJudge(MODEL, DICT, { policy: defaultCheckPolicy() });
  const p = projectRows(rows, MODEL, TERMS, 'ERP');

  it('[ARCH-13.3] 살아 있는 속성마다 한 행 — 지운 속성 · 참조 엔터티 · 지운 엔터티 제외', () => {
    expect(p.attrs.map((r) => r.itemId).sort()).toEqual(['a1', 'a2', 'a3', 'a5', 'a6']);
    expect(p.entities.map((r) => r.itemId).sort()).toEqual(['e1', 'e2']);
  });

  it('[ARCH-13.3][MD-53] 칸 — 이름 · 물리명 · 타입 · 판정 상태 · 코드 · 사유(stdReasonOf) · 용어 · 도메인 · s · gone · xt(null)', () => {
    const a1 = p.attrs.find((r) => r.itemId === 'a1')!;
    expect(a1).toEqual({
      itemId: 'a1', entId: 'e1', name: '고객번호', phys: 'CUST_NO', t: 'N', len: 10, scale: 0, termId: 'T1', domainId: 'D1',
      st: 'okapply', code: 'T-HAVE', reason: 'term_unset', cand: null, s: 'comb', gone: false, xt: null, sig: expect.any(String),
    });
    const by = Object.fromEntries(p.attrs.map((r) => [r.itemId, r]));
    expect([by.a2!.code, by.a2!.reason, by.a2!.termId, by.a2!.domainId]).toEqual(['T-COMB', 'term_missing', null, null]);
    expect([by.a3!.st, by.a3!.code, by.a3!.reason]).toEqual(['unreg', 'W-UNREG', 'term_missing']);
    expect([by.a5!.st, by.a5!.code, by.a5!.reason]).toEqual(['na', 'X-NA-RULE', null]);
    // 저장된 표준 표시(extra s)가 있으면 s = 그 값
    expect([by.a6!.st, by.a6!.code, by.a6!.s]).toEqual(['ex', 'X-EX', 'ex']);
    for (const r of rows) {
      const got = r.entRow ? p.entities.find((x) => x.itemId === r.e) : p.attrs.find((x) => x.itemId === r.ai);
      expect(got?.reason ?? null).toBe(stdReasonOf(r.code, !!r.entRow));
    }
  });

  it('[ARCH-13.3][MD-54] 엔터티 행 — 테이블명이 있어도 엔터티 용어가 없으면 엔터티 용어 미지정(E-NAME · entity_term_unset), 테이블명이 없으면 엔터티 판정 그대로 · 시스템 코드', () => {
    const e1 = p.entities.find((r) => r.itemId === 'e1')!;
    expect(e1).toEqual({ itemId: 'e1', systemCode: 'ERP', name: '고객', phys: 'TB_CUST', termId: null, st: 'comb', code: 'E-NAME', reason: 'entity_term_unset', sig: expect.any(String) });
    const e2 = p.entities.find((r) => r.itemId === 'e2')!;
    expect([e2.st, e2.code, e2.reason, e2.phys]).toEqual(['comb', 'E-NAME', 'entity_term_unset', '']);
  });

  it('[MD-54] 엔터티 판정 사유 3종 — 엔터티 용어 물리명(CUST_M)과 테이블명 줄기가 다르면 table_ne_entity_term, 접미만 다르면 class_suffix_mismatch, 같으면 사유 없음(판정 칸 null)', () => {
    const ent = (id: string, phys: string) => ({ id, name: '고객기본', phys, desc: '', ref: null, attrs: [] });
    const m = { entities: [ent('x1', 'KOGAEK_M'), ent('x2', 'CUST_D'), ent('x3', 'CUST_M'), ent('x4', 'cust_m'), { ...ent('x5', 'G16N_X_M'), name: '뷁쀍' }], relations: [] } as unknown as ModelCheckModel;
    const terms: StdAlignTerm[] = [{ id: 'ET9', kind: 'entity-term', name: '고객기본', abbr: 'CUST_M', domainId: null, ver: 1, status: 'active' }];
    const q = projectRows(stdJudge(m, DICT, { policy: defaultCheckPolicy() }), m, terms, 'ERP');
    const by = Object.fromEntries(q.entities.map((r) => [r.itemId, [r.st, r.code, r.reason, r.termId]]));
    expect(by.x1).toEqual(['rule', 'P-RULE', 'table_ne_entity_term', 'ET9']);
    expect(by.x2).toEqual(['rule', 'P-RULE', 'class_suffix_mismatch', 'ET9']);
    expect(by.x3).toEqual([null, null, null, 'ET9']);
    expect(by.x4).toEqual([null, null, null, 'ET9']);
    expect(by.x5).toEqual(['comb', 'E-NAME', 'entity_term_unset', null]);
    // 엔터티 사유는 엔터티 행에만(MD-53 — 속성 행 12개와 섞이지 않는다)
    for (const r of q.entities) if (r.reason) expect(['entity_term_unset', 'table_ne_entity_term', 'class_suffix_mismatch']).toContain(r.reason);
  });

  it('[TPG6F11-05][MD-54] 머리 건수 = 목록과 같은 엔터티 판정 — 투영이 더한 엔터티 행(테이블명 있음 · 엔터티 용어 미지정 등)도 상태별 수 · total · todo · left에 센다', () => {
    const ent = (id: string, name: string, phys: string) => ({ id, name, phys, desc: '', ref: null, attrs: [] });
    const m = { entities: [ent('x1', '고객기본', 'KOGAEK_M'), ent('x3', '고객기본', 'CUST_M'), ent('x5', '뷁쀍', 'G16N_X_M'), ent('x6', '이름없는표', '')], relations: [] } as unknown as ModelCheckModel;
    const terms: StdAlignTerm[] = [{ id: 'ET9', kind: 'entity-term', name: '고객기본', abbr: 'CUST_M', domainId: null, ver: 1, status: 'active' }];
    const judged = stdJudge(m, DICT, { policy: defaultCheckPolicy() });
    const base = judgeCounts(judged);
    expect([base.total, base.comb, base.rule]).toEqual([1, 1, 0]); // rules 판정 행은 테이블명 없는 x6 하나
    const p = projectRows(judged, m, terms, 'ERP');
    const listed = p.entities.filter((e) => e.st !== null);
    expect(listed.map((e) => [e.itemId, e.st]).sort()).toEqual([['x1', 'rule'], ['x5', 'comb'], ['x6', 'comb']]);
    const c = countsWithEntities(base, judged, p.entities);
    // 목록에 나오는 행 수 = 건수(엔터티 미지정만 남아도 칩이 0이 되지 않는다)
    expect([c.total, c.comb, c.rule, c.todo, c.left]).toEqual([3, 2, 1, 3, 3]);
    expect(c.total).toBe(listed.length + p.attrs.length);
    // 판정 행이 이미 있는 엔터티(x6)는 두 번 세지 않는다 · 판정 칸이 null인 엔터티(x3)는 세지 않는다
    expect(countsWithEntities(base, judged, [])).toEqual({ ...base });
    // 실제 계산 경로(computeJudge)도 같은 수
    const got = computeJudge({ source: { model: m, systemCode: 'ERP' }, input: { dict: DICT, opts: { policy: defaultCheckPolicy() }, terms } } as never);
    expect(got.counts).toEqual(c);
    expect(got.refs.filter((r) => r.itemId === 'x1').map((r) => r.refKind)).toContain('entity_term'); // TPG6F11-02 — 테이블명 있는 엔터티의 역참조
  });

  it('[MD-51] 속성에 건 용어의 약어가 바뀌면(물리명 ≠ 지금 용어 약어) 준수 판정 행의 사유 = link_basis_changed — 모델은 그대로, 약어가 같으면 사유 없음 · 연결 표시가 없는 속성은 그대로', () => {
    const m = {
      entities: [{ id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', ref: null, attrs: [attr('k1', '고객번호', 'CUST_NO'), attr('k2', '고객번호', 'CUST_NO'), attr('k3', '고객번호', 'OLD_NO')] }],
      relations: [], extra: { attrs: { k1: { s: 'ok', term: 'T1' }, k2: { s: 'ok', term: 'T1' } } },
    } as unknown as ModelCheckModel;
    const judged = stdJudge(m, DICT, { policy: defaultCheckPolicy() });
    const same = Object.fromEntries(projectRows(judged, m, TERMS, 'ERP').attrs.map((r) => [r.itemId, r]));
    expect([same.k1!.st, same.k1!.code, same.k1!.reason]).toEqual(['ok', 'OK', null]);
    // 사전에서 용어 약어가 CUST_NO → CSTM_NO로 바뀜(단어 약어 변경 승인) — 모델 물리명은 CUST_NO 그대로
    const changed = Object.fromEntries(projectRows(judged, m, [{ ...TERMS[0]!, abbr: 'CSTM_NO', ver: 2 }], 'ERP').attrs.map((r) => [r.itemId, r]));
    expect([changed.k1!.st, changed.k1!.code, changed.k1!.reason, changed.k1!.phys]).toEqual(['ok', 'OK', 'link_basis_changed', 'CUST_NO']);
    expect(changed.k2!.reason).toBe('link_basis_changed');
    // [TPG6F11-06] 용어가 한 번도 바뀌지 않았으면(V1) 사전 쪽 기준은 그대로다 — 물리명만 다른 것은 ‘연결 기준 변경’이 아니다(틀린 양성 막음)
    const m1 = { ...m, entities: [{ ...m.entities[0]!, attrs: [attr('k1', '고객번호', 'MY_OWN_NO')] }], extra: { attrs: { k1: { s: 'ok', term: 'T1' } } } } as unknown as ModelCheckModel;
    const untouched = projectRows(stdJudge(m1, DICT, { policy: defaultCheckPolicy() }), m1, TERMS, 'ERP').attrs[0]!;
    expect([untouched.code, untouched.reason]).toEqual(['OK', null]);
    // 용어가 바뀐 적이 있고(V2 이상) 물리명이 지금 약어와 다르면 연결 기준 변경
    const touched = projectRows(stdJudge(m1, DICT, { policy: defaultCheckPolicy() }), m1, [{ ...TERMS[0]!, ver: 2 }], 'ERP').attrs[0]!;
    expect(touched.reason).toBe('link_basis_changed');
    // 연결 표시(extra term)가 없는 속성은 일반 판정 사유 그대로
    expect(changed.k3!.reason).toBe(stdReasonOf(changed.k3!.code, false));
  });

  it('[ARCH-13.3] 엔터티 용어가 있으면 term_id(살아 있는 같은 이름 엔터티 용어)', () => {
    const terms: StdAlignTerm[] = [...TERMS, { id: 'ET1', kind: 'entity-term', name: '주문', abbr: 'ORD', domainId: null, ver: 1, status: 'active' }];
    const q = projectRows(rows, MODEL, terms, 'ERP');
    expect(q.entities.find((r) => r.itemId === 'e2')!.termId).toBe('ET1');
  });
});

describe('[BH-model-372] 투영 행 판정 입력 지문(sig — T-P2-G6F26)', () => {
  it('[BH-model-372] 판정과 같은 모델에서 행마다 sig — rules judgeInputSigs와 같은 값, 판정 칸이 바뀐 행만 sig가 바뀐다', () => {
    const p = projectRows(stdJudge(MODEL, DICT, { policy: defaultCheckPolicy() }), MODEL, TERMS, 'ERP');
    const want = judgeInputSigs(MODEL);
    for (const r of p.attrs) expect(r.sig).toBe(want.byEnt[r.entId]![r.itemId]);
    for (const r of p.entities) expect(r.sig).toBe(want.entities[r.itemId]);
    const m2 = { ...MODEL, extra: { attrs: { ...MODEL.extra!.attrs, a5: { s: 'na' as const } } } } as ModelCheckModel;
    const q = computeJudge({ source: { model: m2, systemCode: 'ERP' }, input: { dict: DICT, opts: { policy: defaultCheckPolicy() }, terms: TERMS } } as unknown as Parameters<typeof computeJudge>[0]).rows;
    const by = (x: typeof p.attrs) => Object.fromEntries(x.map((r) => [r.itemId, r.sig]));
    expect(by(q.attrs).a5).not.toBe(by(p.attrs).a5);
    expect(by(q.attrs).a1).toBe(by(p.attrs).a1);
  });

  it('[TPG6F26-02] 두 엔터티에 같은 속성 id — 판정은 (엔터티, 속성)으로 붙고, 투영은 문서 순서 첫 엔터티 행만(자기 판정 · 자기 sig · 열쇠 중복 없음)', () => {
    const m = { entities: [
      { id: 'e1', name: '고객', phys: '', desc: '', ref: null, attrs: [attr('x1', '고객번호', 'CUST_NO')] },
      { id: 'e2', name: '주문', phys: '', desc: '', ref: null, attrs: [attr('x1', '모름칸', 'UNK')] },
    ], relations: [] } as unknown as ModelCheckModel;
    const jr = stdJudge(m, DICT, { policy: defaultCheckPolicy() });
    const mine = jr.find((r) => r.e === 'e1' && r.ai === 'x1')!;
    expect(jr.find((r) => r.e === 'e2' && r.ai === 'x1')!.st).not.toBe(mine.st); // 두 행 판정이 다르다(덮어쓰면 드러난다)
    const q = projectRows(jr, m, TERMS, 'ERP');
    expect(q.attrs).toHaveLength(1);
    expect(q.attrs[0]).toMatchObject({ itemId: 'x1', entId: 'e1', name: '고객번호', st: mine.st, code: mine.code, sig: judgeInputSigs(m).byEnt.e1!.x1 });
  });
});

describe('modelOfSnapshot · 열린 신청 항목', () => {
  it('[ARCH-13.3] 스냅샷 본문 → 모델(엔터티 · 관계 · extra는 있으면) — 빈 · 이전 판 본문은 빈 모델', () => {
    expect(modelOfSnapshot(null)).toEqual({ entities: [], relations: [] });
    expect(modelOfSnapshot({ schemaVer: 1, entities: [{ id: 'e' }], relations: [{ id: 'r' }], views: [], memos: [] })).toEqual({ entities: [{ id: 'e' }], relations: [{ id: 'r' }] });
    expect(modelOfSnapshot({ entities: 'x', extra: { attrs: {} } })).toEqual({ entities: [], relations: [], extra: { attrs: {} } });
  });
  it('[F-572] 작업본 문서 표준 표시 → toDdlExtra 결과가 extra로(api checkModelOf와 같은 변환) · 본문 extra 위에 항목 · 칸 단위로 덮음 · 깨진 엔터티도 던지지 않음', () => {
    const doc = createDoc({ systemCode: 'J', area: 'a', ver: 1 });
    addEntity(doc, { id: 'e1', name: '예치', phys: 'TB_DPS', attrs: [{ id: 'm1', name: '예치한도', phys: '', type: 'V', len: 10 }, { id: 'm2', name: '예치칸', phys: '', type: 'V', len: 10 }, { id: 'm3', name: '모름', phys: '', type: 'V', len: 10 }] });
    setAttrStd(doc, 'e1', 'm1', { s: 'req', reqDoc: 'D-1' });
    setAttrStd(doc, 'e1', 'm2', { s: 'ex', exReason: '외부' });
    setEntityStd(doc, 'e1', { reqDoc: 'D-1' });
    const snap = toSnapshot(doc);
    expect(modelOfSnapshot(snap).extra).toEqual(toDdlExtra(snap));
    expect(modelOfSnapshot(snap).extra!.attrs!.m3).toBeUndefined();
    const merged = modelOfSnapshot({ ...snap, extra: { attrs: { m1: { s: 'ok', domain: 'D-9' }, m9: { s: 'na' } } } }).extra;
    expect(merged).toEqual({ attrs: { m1: { s: 'req', reqDoc: 'D-1', domain: 'D-9' }, m2: { s: 'ex', exReason: '외부' }, m9: { s: 'na' } }, entities: { e1: { reqDoc: 'D-1' } } });
    expect(modelOfSnapshot({ entities: [{ id: 'x' }, null] })).toEqual({ entities: [{ id: 'x' }, null], relations: [] });
    expect(mergeExtra(undefined, {})).toBeUndefined();
  });
  it('[ARCH-13.3] 열린 신청 → 검사 항목(apps/api toCheckItem 규칙 — after의 이름 · 약어 우선 · 칸 이름 바꿈)', () => {
    expect(openItemOf({ key: 'k', kind: 'word', op: 'add', item_id: null, name: '고객', abbr: 'CUST', after: null })).toEqual({ key: 'k', kind: 'word', op: 'add', name: '고객', abbr: 'CUST' });
    expect(openItemOf({ key: 'k', kind: 'word', op: 'change', item_id: 'W1', name: '옛', abbr: null, after: { name: ' 새 ', abbr: 'NEW', synonyms: ['a', 1], forbidden: ['b'], isFormat: true, eng: 'e', description: 'd', dom: 'D' } }))
      .toEqual({ key: 'k', kind: 'word', op: 'change', id: 'W1', name: '새', abbr: 'NEW', syn: ['a'], forbid: ['b'], isFormat: true, eng: 'e', desc: 'd', dom: 'D' });
  });
});
