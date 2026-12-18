import { describe, expect, it } from 'vitest';
import type { StdAlignWizardChange } from '@neodb/domain';
import type { TermSig } from '@neodb/model-doc';
import { bulkPayload } from '../../src/std-align/std-align-calc.js';

// T-P6-302c 항목 2 · D-188 4항 보정 — bulk 항목 sig: set.term이 문자열이고 그 용어의 서명이 있으면 싣는다
const BASIS = { srcSeq: 1, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 1 };
const SIG: TermSig = { term: 'T-1', dom: 'D-1', h: 'a'.repeat(64) };
const ch = (itemId: string, action: StdAlignWizardChange['action'], fields: StdAlignWizardChange['fields']): StdAlignWizardChange =>
  ({ itemId, kind: 'attr', entityId: 'e1', action, fields } as StdAlignWizardChange);

describe('[F-696] bulkPayload sig', () => {
  it('용어를 쓰는 항목엔 그 용어 서명 · term이 없거나 null · 서명 없는 용어면 칸 없음', () => {
    const p = bulkPayload(BASIS, [
      ch('a1', 'apply_term', { term: { before: null, after: 'T-1' }, s: { before: null, after: 'ok' } }),
      ch('a2', 'relink', { term: { before: 'T-1', after: 'T-NONE' } }),
      ch('a3', 'keep_ex', { s: { before: null, after: 'ex' } }),
      ch('a4', 'mark_na', { term: { before: 'T-1', after: null } }),
    ], () => ({}), new Map(), 'align', new Map([['T-1', SIG]]));
    expect(p.items[0]!.sig).toEqual(SIG);
    for (const it of p.items.slice(1)) expect(it, it.itemId).not.toHaveProperty('sig');
  });
  it('[TP6302c-02] set에 term이 없으면 termOf(지금 연결 용어)의 서명 · term null이면 termOf를 보지 않는다', () => {
    const termOf = (c: StdAlignWizardChange) => (c.action === 'apply_term' || c.action === 'relink' ? 'T-1' : null);
    const p = bulkPayload(BASIS, [
      ch('a1', 'apply_term', { phys: { before: 'X', after: 'CUST_NO' } }),
      ch('a2', 'relink', { s: { before: null, after: 'ok' } }),
      ch('a3', 'keep_ex', { s: { before: null, after: 'ex' } }),
      ch('a4', 'apply_term', { term: { before: 'T-1', after: null } }),
    ], () => ({}), new Map(), 'align', new Map([['T-1', SIG]]), termOf);
    expect(p.items.map((x) => x.sig ?? null)).toEqual([SIG, SIG, null, null]);
  });
  it('서명 맵을 주지 않으면(기본) 칸 없음', () => {
    const p = bulkPayload(BASIS, [ch('a1', 'apply_term', { term: { before: null, after: 'T-1' } })], () => ({}));
    expect(p.items[0]).not.toHaveProperty('sig');
  });
});
