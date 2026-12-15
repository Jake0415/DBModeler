// T-P3-802 — 속성 선택 칸 sec(개인정보 직접 지정 · D-111) · codeId(코드 그룹 연결 · MD-32): 있을 때만 존재 · 옛 문서 호환 · 옮기기/되돌리기/비교에서 유지 · 쓰기 검증.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { AttrSecurity } from '@neodb/domain';
import { attrCodeProblem, attrPrivacy, domainSecurityLookup, modelDiffCount, type ModelCheckModel } from '@neodb/rules';
import {
  addAttr, addAttribute, addEntity, applyFkPlan, attrsOf, buildImport, canonicalize, checkStructure, checkpointApply, checkpointDiff, createDoc, deleteEntity, entitiesMap, fromSnapshot, liveItems,
  physModelOf, physSnapshotOf, readEntityById, refreshRefCopy, reviveEntity, setAttr, setAttrStd, setAttrs, toSnapshot, validateUpdate, type AttrInput, type AttrSnap, type ImportInput, type YMap,
} from '../src/index.js';
import { clone, countUpdates, exchange } from './fixtures.js';

const META = { systemCode: 'HR', area: 'a-hr', ver: 1 };
const SEC: AttrSecurity = { kind: 'unique', enc: 'two', basis: '개인정보 보호법 24조', why: '주민번호를 담음' };
const COD = 'c-sex';

function base(extra: Partial<AttrInput> = { sec: SEC, codeId: COD, term: 't-rrn', dom: 'd-rrn' }): Y.Doc {
  const doc = createDoc(META);
  addEntity(doc, { id: 'e1', name: '사원', phys: 'EMP', attrs: [{ id: 'a0', name: '사번', phys: 'EMP_NO', type: 'V', len: 10, pk: true, nn: true }, { id: 'a1', name: '주민번호', phys: 'RRN', type: 'V', len: 13, ...extra }] });
  addEntity(doc, { id: 'e2', name: '부서', phys: 'DEPT', attrs: [{ id: 'b1', name: '부서코드', phys: 'DEPT_CD', pk: true, nn: true }] });
  return doc;
}
const raw = (doc: Y.Doc, e = 'e1', a = 'a1'): YMap => attrsOf(doc, e)!.get(a)!;
const snapOf = (doc: Y.Doc, e = 'e1', a = 'a1'): AttrSnap => readEntityById(doc, e)!.attrs.find((x) => x.id === a)!;
const keeps = (x: AttrSnap | undefined): void => expect(x).toMatchObject({ sec: SEC, codeId: COD });
/** 편집자 쪽에서 fn을 한 갱신으로 만들어 쓰기 검증 */
function tryWrite(doc: Y.Doc, fn: (c: Y.Doc) => void) {
  const c = clone(doc), sv = Y.encodeStateVector(c);
  c.transact(() => fn(c));
  return validateUpdate(doc, Y.encodeStateAsUpdate(c, sv));
}

describe('T-P3-802 칸 — 있을 때만 존재', () => {
  it('만들면 칸이 있고 스냅샷에 domain 파서가 읽은 값으로 나온다 · term도 그대로 남는다', () => {
    const a = snapOf(base());
    keeps(a);
    expect(a).toMatchObject({ term: 't-rrn', dom: 'd-rrn' });
  });

  it('없으면 문서에도 스냅샷에도 키가 없다(null · 빈 값으로 만들어도)', () => {
    for (const x of [{}, { sec: null, codeId: null }, { codeId: '' }, { sec: { kind: null, enc: null, basis: null, why: '' }, codeId: '  ' }] as Partial<AttrInput>[]) {
      const doc = base(x);
      expect([raw(doc).has('sec'), raw(doc).has('codeId')]).toEqual([false, false]);
      expect(Object.keys(snapOf(doc)).filter((k) => k === 'sec' || k === 'codeId')).toEqual([]);
    }
  });

  it('setAttr — 쓰고 · 같은 값이면 갱신 0 · null이면 키를 지운다 · 이미 없으면 갱신 0', () => {
    const doc = base({});
    expect(setAttr(doc, 'e1', 'a1', { sec: SEC, codeId: COD })).toBe(true);
    keeps(snapOf(doc));
    expect(countUpdates(doc, () => expect(setAttr(doc, 'e1', 'a1', { sec: { ...SEC }, codeId: COD })).toBe(false))).toBe(0);
    expect(setAttr(doc, 'e1', 'a1', { sec: null })).toBe(true);
    expect([raw(doc).has('sec'), raw(doc).get('codeId')]).toEqual([false, COD]);
    expect(setAttr(doc, 'e1', 'a1', { codeId: '' })).toBe(true);
    expect(raw(doc).has('codeId')).toBe(false);
    expect(countUpdates(doc, () => expect(setAttr(doc, 'e1', 'a1', { sec: null, codeId: null })).toBe(false))).toBe(0);
  });

  it('setAttr — 값 하나(객체)로 바뀐다: 칸 일부만 바꿔도 sec 전체가 새 값', () => {
    const doc = base();
    const next: AttrSecurity = { kind: 'sensitive', enc: null, basis: null, why: '건강 정보' };
    expect(setAttr(doc, 'e1', 'a1', { sec: next })).toBe(true);
    expect(raw(doc).get('sec')).toEqual(next);
  });

  it('setAttrs — 여러 속성에서 지우고 쓴 수를 센다', () => {
    const doc = base();
    expect(setAttrs(doc, [{ eid: 'e1', aid: 'a1', patch: { sec: null, codeId: null } }, { eid: 'e2', aid: 'b1', patch: { codeId: COD } }, { eid: 'e2', aid: 'b1', patch: { codeId: COD } }])).toBe(2);
    expect(raw(doc).has('sec') || raw(doc).has('codeId')).toBe(false);
    expect(raw(doc, 'e2', 'b1').get('codeId')).toBe(COD);
  });

  it('형식이 틀린 값은 던지고 문서는 그대로(갱신 0)', () => {
    const doc = base();
    for (const bad of [{ kind: 'secret', enc: null, basis: null, why: 'x' }, '개인정보', true, { ...SEC, why: '가'.repeat(501) }]) {
      expect(countUpdates(doc, () => expect(() => setAttr(doc, 'e1', 'a1', { sec: bad as unknown as AttrSecurity })).toThrow('개인정보'))).toBe(0);
      expect(() => addAttr(doc, 'e2', { name: 'x', sec: bad as unknown as AttrSecurity })).toThrow('개인정보');
    }
    expect(() => setAttr(doc, 'e1', 'a1', { codeId: 3 as unknown as string })).toThrow('codeId');
    keeps(snapOf(doc));
  });
});

describe('T-P3-802 옛 문서 호환', () => {
  it('칸이 없는 문서의 정규화 문자열(해시)에 새 칸이 나오지 않고, 왕복도 같다', () => {
    const s = toSnapshot(base({}));
    expect(canonicalize(s)).not.toMatch(/"sec"|"codeId"/);
    expect(canonicalize(toSnapshot(fromSnapshot(s)))).toBe(canonicalize(s));
  });

  it('모르는 값이 든 문서 — 그대로 읽히고(칸 없음) · 읽기만으로 문서가 바뀌지 않고 · 원래 값은 문서에 남는다', () => {
    for (const [sec, codeId] of [['개인정보', ''], [true, 7], [{ kind: '모름', enc: 1 }, null], [[SEC], { id: 'c' }]] as const) {
      const doc = base({});
      raw(doc).set('sec', sec);
      raw(doc).set('codeId', codeId);
      const before = Y.encodeStateAsUpdate(doc);
      const n = countUpdates(doc, () => {
        expect(snapOf(doc)).not.toHaveProperty('sec');
        expect(snapOf(doc)).not.toHaveProperty('codeId');
        const s = toSnapshot(doc);
        fromSnapshot(s);
        checkStructure(doc);
        physSnapshotOf(doc);
        checkpointDiff(s, doc);
      });
      expect(n).toBe(0);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
      expect(raw(doc).get('sec')).toEqual(sec);
    }
  });

  it('스냅샷 본문에 모르는 값이 있어도 새 문서를 만들 수 있다 · 너무 긴 지정도 버리지 않는다', () => {
    const s = toSnapshot(base());
    const a = s.entities.find((e) => e.id === 'e1')!.attrs[1]!;
    (a as { sec: unknown; codeId: unknown }).sec = '개인정보';
    (a as { codeId: unknown }).codeId = 5;
    expect(snapOf(fromSnapshot(s))).not.toHaveProperty('sec');
    const long = { ...SEC, why: '가'.repeat(600) };
    a.sec = long;
    expect(snapOf(fromSnapshot(s)).sec).toEqual(long);
  });
});

describe('T-P3-802 칸이 사라지지 않는다', () => {
  it('도메인 · 이름 · 타입 바꿈, 표준 표시 쓰기 뒤에도', () => {
    const doc = base();
    setAttr(doc, 'e1', 'a1', { dom: 'd-other', name: '등록번호', type: 'C', len: 14 });
    setAttr(doc, 'e1', 'a1', { dom: null });
    setAttrStd(doc, 'e1', 'a1', { s: 'ok', term: 't-2', sig: null });
    keeps(snapOf(doc));
  });

  it('복사 · 붙여넣기(읽은 속성을 새 id로) · 다른 엔터티로 옮김(같은 값으로 더하고 원래를 지움)', () => {
    const doc = base();
    const { id: _id, ...copy } = snapOf(doc);
    keeps(snapOf(doc, 'e1', addAttribute(doc, 'e1', copy)));
    keeps(snapOf(doc, 'e2', addAttribute(doc, 'e2', copy)));
    addEntity(doc, { ...readEntityById(doc, 'e1')!, id: 'e3', attrs: readEntityById(doc, 'e1')!.attrs.map((a) => ({ ...a, id: `e3-${a.id}` })) });
    keeps(snapOf(doc, 'e3', 'e3-a1'));
  });

  it('확정본 → 다음 버전(fromSnapshot) · 물리 반영 사본(physSnapshotOf → physModelOf) · 동시 편집 병합', () => {
    const doc = base();
    keeps(snapOf(fromSnapshot(JSON.parse(JSON.stringify(toSnapshot(doc))) as ReturnType<typeof toSnapshot>)));
    keeps(physModelOf(physSnapshotOf(doc)).entities.find((e) => e.id === 'e1')!.attrs.find((a) => a.id === 'a1'));
    const b = clone(doc);
    setAttr(doc, 'e1', 'a1', { name: '주민등록번호' });
    setAttr(b, 'e1', 'a1', { codeId: 'c-new' });
    exchange(doc, b);
    expect(snapOf(doc)).toMatchObject({ name: '주민등록번호', sec: SEC, codeId: 'c-new' });
    expect(snapOf(b)).toEqual(snapOf(doc));
  });

  it('엔터티 지움 → 되살림', () => {
    const doc = base();
    deleteEntity(doc, 'e1', { by: 'u' });
    reviveEntity(doc, 'e1');
    keeps(snapOf(doc));
  });

  it('버전 비교 — 시점 비교(checkpointDiff)의 바뀐 칸과 확정본 대비 수(modelDiffCount)에 나온다', () => {
    const doc = base({}), cp = toSnapshot(doc);
    setAttr(doc, 'e1', 'a1', { sec: SEC, codeId: COD });
    const row = checkpointDiff(cp, doc).find((r) => r.key === 'A:e1:a1')!;
    expect([row.op, row.fields.slice().sort()]).toEqual(['set', ['codeId', 'sec']]);
    expect(modelDiffCount(cp as unknown as ModelCheckModel, toSnapshot(doc) as unknown as ModelCheckModel)).toMatchObject({ chgA: 1, total: 1 });
  });

  it('버전 되돌리기(checkpointApply) — 있던 값으로 되돌리고, 그 시점에 없던 칸은 뗀다 · 지운 속성을 다시 만들 때도', () => {
    const o = { grp: 'g', by: 'u', at: '2026-12-11T00:00:00.000Z' };
    const doc = base(), cp = toSnapshot(doc);
    setAttr(doc, 'e1', 'a1', { sec: null, codeId: 'c-other' });
    expect(checkpointApply(doc, cp, ['A:e1:a1'], o).done).toEqual(['A:e1:a1']);
    keeps(snapOf(doc));
    const plain = base({}), cp0 = toSnapshot(plain);
    setAttr(plain, 'e1', 'a1', { sec: SEC, codeId: COD });
    checkpointApply(plain, cp0, ['A:e1:a1'], o);
    expect([raw(plain).has('sec'), raw(plain).has('codeId')]).toEqual([false, false]);
    const gone = base();
    attrsOf(gone, 'e1')!.delete('a1');
    checkpointApply(gone, cp, ['A:e1:a1'], o);
    keeps(snapOf(gone));
  });

  it('FK로 기존 속성 사용(타입 · 도메인을 부모에 맞춤)해도 남는다', () => {
    const doc = base();
    const e = entitiesMap(doc);
    expect(e.has('e2')).toBe(true);
    const ex = (x: string, a: string) => { const m = raw(doc, x, a); return { name: m.get('name'), phys: m.get('phys'), type: m.get('type'), len: m.get('len'), scale: m.get('scale'), pk: m.get('pk'), dom: m.get('dom'), nn: m.get('nn'), ord: m.get('ord'), desc: m.get('desc') } as never; };
    const r = applyFkPlan(doc, { relations: [{ id: 'r1', from: 'e2', to: 'e1', kind: 'nonid' }], rows: [{ relation: 'r1', parent: { attr: 'b1', expect: ex('e2', 'b1') }, choice: 'use', use: { attr: 'a1', expect: ex('e1', 'a1') } }] });
    expect(r).toMatchObject({ ok: true, used: ['a1'] });
    expect(snapOf(doc).dom).toBeNull();
    keeps(snapOf(doc));
  });

  // T-P5-403 수정 1(TP5403-03 · D-169 §3): sec · codeId는 사본 칸(REF_COPY_ATTR_KEYS) — 원본 확정본 값이 사본에 실린다(원본에 없으면 사본에서도 빠진다)
  it('참조 사본을 원본 새 판으로 갱신해도 사본 속성의 칸이 남고(원본 확정본 값) 쓰기 검증도 통과한다', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'x', name: '코드', phys: 'CD', ref: { area: 'a2', id: 'src', ver: 1 }, attrs: [{ id: 'x1', name: '코드', phys: 'CD', sec: SEC, codeId: COD }] });
    const src = { area: 'a2', id: 'src', ver: 2, entity: { name: '코드2', phys: 'CD', desc: '', attrs: [{ name: '코드', phys: 'CD', type: 'V', len: 5, scale: null, pk: true, nn: true, dom: null, desc: '', sec: SEC, codeId: COD }] } };
    const c = clone(doc), sv = Y.encodeStateVector(c);
    expect(refreshRefCopy(c, 'x', src, { by: 'u' }).ok).toBe(true);
    keeps(snapOf(c, 'x', 'x1'));
    expect(validateUpdate(doc, Y.encodeStateAsUpdate(c, sv), { refSources: [src] }).ok).toBe(true);
    expect(tryWrite(doc, (d) => raw(d, 'x', 'x1').set('codeId', 'c-2')).issues.map((i) => i.code)).toEqual(['ref-modified']); // 참조 사본의 칸은 손편집할 수 없다
  });
});

describe('T-P3-802 일괄 — 엑셀 가져오기', () => {
  const col = (phys: string) => ({ phys, logical: phys, t: 'V', len: '13', scale: null, pk: false, required: false, defaultValue: null, desc: null });
  const input = (source: 'deleted' | 'confirmed', more: Partial<ImportInput> = {}): ImportInput => ({
    batchId: 'b1', draft: { tables: [{ phys: 'EMP', logical: '사원', desc: null, columns: [col('EMP_NO'), col('RRN'), col('NEW_COL')] }] },
    plan: { tables: [{ phys: 'EMP', action: 'revive', revive: { source, entityId: 'e1' } }], relations: [] }, otherEntities: {}, ...more,
  });

  it('지운 엔터티 되살리기 — 같은 속성(물리명)의 두 칸이 남는다', () => {
    const doc = base();
    deleteEntity(doc, 'e1', { by: 'u' });
    expect(buildImport(doc, input('deleted')).review).toEqual([]);
    keeps(snapOf(doc));
    expect(snapOf(doc).imp).toBe('b1');
  });

  it('확정본에서 되살리기 — 근거에 두 칸이 있으면 같은 id 속성에 옮기고, 모르는 값은 버린다', () => {
    const src = readEntityById(base(), 'e1')!;
    const doc = createDoc(META);
    expect(buildImport(doc, input('confirmed', { reviveEntities: { e1: src } })).review).toEqual([]);
    keeps(snapOf(doc));
    expect(readEntityById(doc, 'e1')!.attrs.filter((a) => a.sec || a.codeId).map((a) => a.id)).toEqual(['a1']);
    const odd = { ...src, attrs: src.attrs.map((a) => ({ ...a, sec: '개인정보' as never, codeId: 3 as never })) };
    const doc2 = createDoc(META);
    expect(buildImport(doc2, input('confirmed', { reviveEntities: { e1: odd } })).review).toEqual([]);
    expect(snapOf(doc2)).not.toHaveProperty('sec');
  });
});

describe('T-P3-802 쓰기 검증', () => {
  const put = (k: string, v: unknown) => (d: Y.Doc) => { raw(d).set(k, v); };
  const bad = (k: 'sec' | 'codeId') => [{ code: 'format', path: `entities.e1.attrs.a1.${k}`, message: expect.any(String) as unknown as string }];

  it('맞는 값 · 칸 지움은 받는다(500자 = 코드 포인트)', () => {
    const doc = base();
    for (const v of [SEC, { kind: 'general', enc: null, basis: null, why: '' }, { kind: null, enc: 'one', basis: '가'.repeat(500), why: '😀'.repeat(500) }]) expect(tryWrite(doc, put('sec', v))).toEqual({ ok: true, issues: [] });
    expect(tryWrite(doc, put('codeId', 'c-2')).ok).toBe(true);
    expect(tryWrite(doc, (d) => { raw(d).delete('sec'); raw(d).delete('codeId'); }).ok).toBe(true);
  });

  it.each([
    ['글자', '개인정보'], ['참', true], ['null', null], ['배열', [SEC]], ['모르는 구분', { ...SEC, kind: 'secret' }], ['모르는 암호화', { ...SEC, enc: 'both' }], ['none은 null로', { ...SEC, kind: 'none' }],
    ['지정이 없음', { kind: null, enc: null, basis: null, why: '' }], ['칸 빠짐', { kind: 'general', enc: null, basis: null }], ['모르는 칸', { ...SEC, by: 'u' }],
    ['근거 글 형식', { ...SEC, basis: 3 }], ['사유 글 형식', { ...SEC, why: null }], ['긴 근거', { ...SEC, basis: '가'.repeat(501) }], ['긴 사유', { ...SEC, why: '가'.repeat(501) }], ['긴 공백', { ...SEC, why: ' '.repeat(501) }],
  ])('sec 거절 — %s', (_n, v) => {
    expect(tryWrite(base({}), put('sec', v)).issues).toEqual(bad('sec'));
  });

  it('sec를 Y.Map으로 넣으면 거절', () => {
    expect(tryWrite(base({}), (d) => { const m = new Y.Map(); raw(d).set('sec', m); m.set('kind', 'unique'); }).issues).toEqual(bad('sec'));
  });

  it.each([['빈 문자열', ''], ['공백', '  '], ['수', 3], ['null', null], ['객체', { id: 'c' }]])('codeId 거절 — %s', (_n, v) => {
    expect(tryWrite(base({}), put('codeId', v)).issues).toEqual(bad('codeId'));
  });

  it('이미 틀린 값이 든 옛 문서에서 다른 칸 편집 · 틀린 칸 고치기 · 지우기는 막히지 않는다', () => {
    const doc = base({});
    put('sec', '개인정보')(doc);
    put('codeId', '')(doc);
    expect(tryWrite(doc, (d) => { raw(d).set('name', '새 이름'); addAttr(d, 'e2', { name: '추가', sec: SEC }); }).ok).toBe(true);
    expect(tryWrite(doc, put('sec', SEC)).ok).toBe(true);
    expect(tryWrite(doc, (d) => raw(d).delete('sec')).ok).toBe(true);
    expect(tryWrite(doc, (d) => raw(d, 'e2', 'b1').set('codeId', '')).ok).toBe(false); // 다른 속성의 새 손상은 막는다
  });
});

describe('T-P3-802 모델 검증 입력', () => {
  it('스냅샷 속성을 rules에 그대로 넘기면 개인정보 · 코드 그룹(연결 용어의 도메인)이 판정된다', () => {
    const a = liveItems(base()).entities[0]!.attrs.find((x) => x.id === 'a1')!;
    const look = domainSecurityLookup([{ id: 'd-rrn', name: '주민번호', personal: true, encrypted: false, privacyKind: 'general' }]);
    expect(attrPrivacy(a, look)).toMatchObject({ security: { kind: 'unique', enc: 'two', source: 'direct', why: SEC.why, issue: null }, oldNoWhy: false });
    const codes = { code: () => ({ name: '성별', status: 'active', domainId: 'd-code', domainName: '코드' }), domain: () => null, term: (id: string) => (id === 't-rrn' ? { id: 'd-rrn', name: '주민번호' } : null) };
    expect(attrCodeProblem(a, codes as unknown as Parameters<typeof attrCodeProblem>[1])).toMatchObject({ code: 'codeDom' });
  });
});
