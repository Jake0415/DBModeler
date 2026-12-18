import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, stdReasonOf, type CheckDictEntry } from '@neodb/domain';
import { stdJudge, termSigHash, type ModelCheckModel, type StdAlignTerm, type TermSigHashSource } from '@neodb/rules';
import type { TermSig } from '@neodb/model-doc';
import { projectRows } from '../../src/judge/rows.js';

// T-P6-302c 항목 3 · D-188 5항(F-696) — 저장 참조 서명이 있으면 지금 서명과 비교(compareTermSig): changed · relinked → link_basis_changed(연결된 모든 행),
// same → 판정 사유 그대로. 저장 서명이 없으면 지금 추정(D-112) 그대로 · 지금 서명이 없으면(용어 지움) 기존 처리.
const attr = (id: string, name: string, phys: string) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '' });
const w = (id: string, name: string, abbr: string): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active' });
const DICT = { entries: [w('W1', '고객', 'CUST'), w('W2', '번호', 'NO'), w('W3', '이름', 'NM'), { id: 'T1', kind: 'term' as const, name: '고객번호', abbr: 'CUST_NO', ver: 2, status: 'active' as const }] };
const TERMS: StdAlignTerm[] = [
  { id: 'T1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainId: 'D1', codeId: null, ver: 2, status: 'active' },
  { id: 'ET1', kind: 'entity-term', name: '고객', abbr: 'CUST', domainId: null, codeId: null, ver: 1, status: 'active' },
];
const SRC: TermSigHashSource = { term: { id: 'T1', ver: 2 }, words: [{ id: 'W1', ver: 1 }, { id: 'W2', ver: 1 }], dom: { id: 'D1', ver: 1 }, cls: null, grp: null };
const NOW = termSigHash(SRC);
const ENT_SRC: TermSigHashSource = { term: { id: 'ET1', ver: 1 }, words: [{ id: 'W1', ver: 1 }] };

/** k1 = 준수(OK) · 물리명이 지금 약어와 다름(추정이면 link_basis_changed) · k2 = 준수 · 약어 같음 · k3 = 연결했지만 준수 아닌 행(이름이 용어와 다름) */
function model(sig: { k1?: TermSig; k2?: TermSig; k3?: TermSig; e1?: TermSig } = {}): ModelCheckModel {
  const a = (term: string, s?: TermSig) => ({ s: 'ok' as const, term, ...(s ? { sig: s } : {}) });
  return {
    entities: [{ id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', ref: null, attrs: [attr('k1', '고객번호', 'OLD_NO'), attr('k2', '고객번호', 'CUST_NO'), attr('k3', '고객이름', 'CUST_NM')] }],
    relations: [],
    extra: { attrs: { k1: a('T1', sig.k1), k2: a('T1', sig.k2), k3: a('T1', sig.k3) }, entities: { e1: { term: 'ET1', ...(sig.e1 ? { sig: sig.e1 } : {}) } } },
  } as unknown as ModelCheckModel;
}
const project = (m: ModelCheckModel, now: ReadonlyMap<string, TermSig>) => {
  const p = projectRows(stdJudge(m, DICT, { policy: defaultCheckPolicy(), entityTerms: TERMS }), m, TERMS, 'ERP', now);
  return { a: Object.fromEntries(p.attrs.map((r) => [r.itemId, r])), e: p.entities.find((r) => r.itemId === 'e1')! };
};
const nowMap = (...s: TermSig[]) => new Map(s.map((x) => [x.term, x]));

describe('[F-696][MD-51] 저장 참조 서명 비교', () => {
  it('저장 서명 same — 추정(물리명 ≠ 약어 · V2)이 아니라 판정 사유 그대로', () => {
    const { a } = project(model({ k1: NOW, k2: NOW }), nowMap(NOW));
    expect(a.k1!.code).toBe('OK');
    expect(a.k1!.reason).toBe(stdReasonOf(a.k1!.code, false));
    expect(a.k1!.reason).not.toBe('link_basis_changed');
    expect(a.k2!.reason).toBe(stdReasonOf(a.k2!.code, false));
  });

  it('단어 판이 바뀜(changed) — 연결된 모든 행(OK가 아닌 행 포함)이 link_basis_changed', () => {
    const now = termSigHash({ ...SRC, words: [{ id: 'W1', ver: 2 }, { id: 'W2', ver: 1 }] });
    const { a } = project(model({ k1: NOW, k2: NOW, k3: NOW }), nowMap(now));
    expect(a.k3!.code).not.toBe('OK');
    for (const k of ['k1', 'k2', 'k3']) expect(a[k]!.reason, k).toBe('link_basis_changed');
  });

  it('다시 연결(relinked — 가리키는 단어가 달라짐) — link_basis_changed', () => {
    const now = termSigHash({ ...SRC, words: [{ id: 'W1', ver: 1 }, { id: 'W3', ver: 1 }] });
    const { a } = project(model({ k2: NOW }), nowMap(now));
    expect(a.k2!.reason).toBe('link_basis_changed');
  });

  it('저장 서명 없음(옛 연결) — 지금 추정 그대로(D-112: OK · V2 · 물리명 ≠ 약어만)', () => {
    const now = termSigHash({ ...SRC, dom: { id: 'D1', ver: 9 } });
    const { a } = project(model(), nowMap(now));
    expect(a.k1!.reason).toBe('link_basis_changed');
    expect(a.k2!.reason).toBe(stdReasonOf(a.k2!.code, false));
    expect(a.k3!.reason).toBe(stdReasonOf(a.k3!.code, false));
  });

  it('지금 서명 없음(용어 지움 · 서명 맵 없음) — 기존 처리(추정) 그대로', () => {
    for (const now of [new Map<string, TermSig>(), undefined]) {
      const m = model({ k1: NOW, k2: NOW });
      const p = projectRows(stdJudge(m, DICT, { policy: defaultCheckPolicy(), entityTerms: TERMS }), m, TERMS, 'ERP', now);
      const a = Object.fromEntries(p.attrs.map((r) => [r.itemId, r]));
      expect(a.k1!.reason).toBe('link_basis_changed');
      expect(a.k2!.reason).toBe(stdReasonOf(a.k2!.code, false));
    }
  });

  it('엔터티 — 저장 서명이 changed면 link_basis_changed, same이면 판정 사유 그대로', () => {
    const saved = termSigHash(ENT_SRC);
    const same = project(model({ e1: saved }), nowMap(saved)).e;
    expect(same.reason).not.toBe('link_basis_changed');
    const changed = project(model({ e1: saved }), nowMap(termSigHash({ ...ENT_SRC, term: { id: 'ET1', ver: 2 } }))).e;
    expect(changed.reason).toBe('link_basis_changed');
    expect(changed.termId).toBe('ET1');
  });
});
