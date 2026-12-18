// T-P6-302d · D-188 4항 — 화면에서 용어를 연결할 때 API가 준 참조 서명(DictSearchItem.sig)을 그대로 문서 속성 sig로(F-696).
// sig가 없거나 형식이 틀리면(isTermSig 거짓) sig 없이. 실제 Y 문서(fromSnapshot)로 확인.
import { describe, expect, it } from 'vitest';
import { addAttribute, liveItems, fromSnapshot, type TermSig } from '@neodb/model-doc';
import type { DictSearchItem } from '@neodb/api-client';
import { dictSig, termAttrInput } from '../src/pages/model/dict/dictModel';
import { sampleSnapshot } from './modelFixtures';

const SIG: TermSig = { term: 't1', words: ['w1', 'w2'], dom: 'd1', cls: 'c1', grp: 'g1', h: 'a'.repeat(64) };
const term = (over: Partial<DictSearchItem> = {}): DictSearchItem => ({ id: 't1', name: '고객등급', abbr: 'CUST_GRD', description: '', domainName: '코드C2', kind: 'term', src: 'org', status: 'active', ver: 1, ...over });
const BAD = [{ term: 't1' }, { term: 't1', h: '' }, { term: 't1', h: 'x', extra: 1 }, 'sig', null] as unknown as DictSearchItem['sig'][];

describe('dictSig — API가 준 서명만 그대로', () => {
  it('형식이 맞으면 같은 값 · 없거나 틀리면 null', () => {
    expect(dictSig(term({ sig: SIG }))).toEqual(SIG);
    expect(dictSig(term())).toBeNull();
    for (const b of BAD) expect(dictSig(term({ sig: b }))).toBeNull();
  });
});

describe('termAttrInput — 사전 끌어 놓기 · 사전 탭 고르기 입력에 sig', () => {
  const dt = { type: 'C', len: 2, scale: null };
  it('sig가 있으면 입력에 싣고 문서 속성 extra에 같은 sig', () => {
    const inp = termAttrInput(term({ sig: SIG }), dt);
    expect(inp.sig).toEqual(SIG);
    const doc = fromSnapshot(sampleSnapshot());
    const aid = addAttribute(doc, 'e-prod', inp);
    expect(liveItems(doc).entities.find((e) => e.id === 'e-prod')!.attrs.find((a) => a.id === aid)).toMatchObject({ term: 't1', s: 'ok', sig: SIG });
  });
  it('sig 없음 · 틀린 형식 = 입력에 sig 칸 없음 · 문서 속성에도 없음(던지지 않음)', () => {
    for (const s of [undefined, ...BAD]) {
      const inp = termAttrInput(term(s === undefined ? {} : { sig: s }), dt);
      expect('sig' in inp).toBe(false);
      const doc = fromSnapshot(sampleSnapshot());
      const aid = addAttribute(doc, 'e-prod', inp);
      const a = liveItems(doc).entities.find((e) => e.id === 'e-prod')!.attrs.find((x) => x.id === aid)!;
      expect(a.term).toBe('t1');
      expect(a.sig).toBeUndefined();
    }
  });
});
