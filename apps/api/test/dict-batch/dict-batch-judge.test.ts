import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { classifyDictRows, type DictBatchCtx, type DictBatchKindR, type DictRowCurrent, type DictRowInput, type DictRowValuesR } from '@neodb/rules';
import { judgeBatchRows, judgeBatchRowsYielding, pairRows } from '../../src/dict-batch/dict-batch-ctx.js';
import { pairDictRow } from '@neodb/rules';

/**
 * T-P3-114 — 큰 묶음 재판정: 행마다 좁힌 사전 · 결재 중 항목으로 돌려도 rules classifyDictRows(전체를 넘김)와 결과가 같고,
 * 행 수 × 사전 · 결재 중 항목 수로 돌지 않으며, 긴 판정이 이벤트 루프에 양보하는지.
 */
function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}
const SYL = ['고객', '번호', '고', '객', '금액', '명', '계좌', '고객번', 'Ab', '기본'];
const ABBR = ['CUST', 'CUS', 'CUSTX', 'CU', '', 'NO', 'cust', 'AMT', 'AMTX'];
const DOMS = ['번호V20', '금액N15', '코드C2', '없음V1'];
const TYPES = [{ ab: 'V', n: '문자', arg: 'n' as const, active: true, scope: '공통' }, { ab: 'N', n: '숫자', arg: 'p,s' as const, active: true, scope: '공통' }];
const CLASSES = [{ name: '번호', fw: '번호', group: 'g1', active: true }, { name: '금액', fw: '금액', group: 'g1', active: true }];

function world(seed: number, kind: DictBatchKindR): { inputs: DictRowInput[]; ctx: DictBatchCtx } {
  const r = rng(seed);
  const of = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const yes = (p: number) => r() < p;
  const nm = () => Array.from({ length: 1 + Math.floor(r() * 3) }, () => of(SYL)).join('');
  const vals = (): DictRowValuesR => kind === 'code' ? { grp: of(['등급', '상태']), v: of(['1', '2', '03']), nm: of(['가', '나']) }
    : kind === 'domain' ? { dg: of(['번호', '금액', '없음']), type: of(['V', 'N', 'Z']), len: of(['10', '20', '']), scale: of(['', '2']), desc: of(['', '설명']) }
      : kind === 'term' ? { name: yes(0.1) ? ` ${nm()}` : nm(), dom: of(DOMS), desc: of(['', '설명']) } : { name: yes(0.05) ? '' : nm(), abbr: of(ABBR), eng: of(['e', 'f']), desc: '' };
  const dict: CheckDictEntry[] = Array.from({ length: 30 }, (_, i) => {
    const k = yes(0.6) ? 'word' as const : of(['domain', 'term', 'code'] as const);
    return { id: `X-${i}`, kind: k, name: k === 'word' ? of(SYL) : k === 'domain' ? of(DOMS) : nm(), abbr: of(ABBR), ver: 1, status: of(['active', 'active', 'retired'] as const), ...(yes(0.2) ? { forbid: [of(SYL)], syn: [of(SYL)] } : {}), ...(yes(0.3) ? { isFormat: true, cls: '번호' } : {}) };
  });
  const inputs = Array.from({ length: 30 }, (_, i): DictRowInput => {
    const cur: DictRowCurrent | null = yes(0.4) && kind !== 'code' ? { id: `X-${Math.floor(r() * 30)}`, ver: 2, values: vals() } : null;
    return {
      kind, n: i + 1, r: i + 2, values: vals(), itemId: cur && yes(0.7) ? cur.id : null, itemVer: cur ? of([1, 2]) : null, cur, base: cur && yes(0.5) ? vals() : null,
      choice: yes(0.2) ? 'file' : null, pick: yes(0.2) ? 0 : null, fileRule: yes(0.05) ? { rule: 'X-ZERO', bad: 'name', why: '앞 0' } : null,
    };
  });
  const open = Array.from({ length: 12 }, (_, i) => ({ doc: yes(0.4) ? null : `REQ-${i}`, docId: `REQ-${i}`, item: { kind: of(['word', 'word', 'domain', 'term'] as const), op: 'add' as const, name: yes(0.5) ? of(SYL) : yes(0.5) ? of(DOMS) : nm(), abbr: of(ABBR) } }));
  return {
    inputs,
    ctx: {
      dict, open, policy: defaultCheckPolicy(), types: TYPES, classes: CLASSES, groups: [{ id: 'g1', name: '식별', active: true }],
      codes: { 등급: { id: 'C-1', len: 1, dom: '코드C1', vals: [{ v: '1', nm: '가', ord: 0 }] } }, edits: { 'X-3': { docId: 'REQ-9', doc: null }, 'X-5': { docId: 'REQ-8', doc: 'REQ-8' } },
    },
  };
}

describe('[T-P3-114] 큰 묶음 재판정', () => {
  it('[T-P3-114] 무작위 묶음(네 종류 × 150벌 × 30행) — classifyDictRows 전체 판정과 모든 칸이 같다(분류가 고루 나온다)', async () => {
    const seen = new Set<string>();
    for (const kind of ['word', 'domain', 'term', 'code'] as const) for (let s = 1; s <= 150; s++) {
      const { inputs, ctx } = world(s * 7919, kind);
      const full = classifyDictRows(inputs, ctx);
      expect(judgeBatchRows(inputs, ctx), `${kind} ${s}`).toEqual(full);
      if (s % 10 === 0) expect(await judgeBatchRowsYielding(inputs, ctx)).toEqual(full);
      for (const j of full) seen.add(j.st).add(j.rule ?? '');
    }
    for (const x of ['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'X-NAMEDUP', 'X-DUPID', 'X-ZERO', 'T-UNKWORD', 'CV-DUP', 'CV-LEN']) expect([...seen], x).toContain(x);
  }, 60_000);

  it('[T-P3-114] 행 수 × (사전 + 결재 중) 전체를 훑지 않는다 — 읽는 횟수가 자료 크기에 비례', () => {
    const N = 600;
    let reads = 0;
    const counted = <T extends { name: string }>(x: T): T => { const v = x.name; return Object.defineProperty(x, 'name', { get: () => { reads += 1; return v; }, enumerable: true }); };
    const nameOf = (i: number) => String.fromCharCode(0xb098 + (i % 100), 0xb098 + Math.floor(i / 100));
    const abbrOf = (i: number) => `${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26))}QZ`;
    const dict = Array.from({ length: N }, (_, i) => counted({ id: `W-${i}`, kind: 'word' as const, name: nameOf(i), abbr: abbrOf(i), ver: 1, status: 'active' as const }));
    const open = Array.from({ length: N }, (_, i) => ({ doc: 'REQ-1', docId: 'REQ-1', item: counted({ kind: 'word' as const, op: 'add' as const, name: nameOf(i + 2000), abbr: 'ZZ' }) }));
    const inputs = Array.from({ length: N }, (_, i): DictRowInput => ({ kind: 'word', n: i + 1, r: i + 2, values: { name: nameOf(i + 4000), abbr: `N${abbrOf(i)}`, eng: 'e' } }));
    judgeBatchRows(inputs, { dict, open, policy: defaultCheckPolicy() });
    expect(reads).toBeLessThan(N * 40);
  });

  it('[T-P3-114] 긴 판정은 도는 동안 다른 일이 끼어들 수 있다(이벤트 루프 양보)', async () => {
    const inputs = Array.from({ length: 20_000 }, (_, i): DictRowInput => ({ kind: 'word', n: i + 1, r: i + 2, values: { name: `단어${i}`, abbr: `A${i}`, eng: 'e' } }));
    let done = false, between = 0;
    const tick = () => { if (done) return; between += 1; setImmediate(tick); };
    setImmediate(tick);
    const js = await judgeBatchRowsYielding(inputs, { dict: [], policy: defaultCheckPolicy() });
    done = true;
    expect(js).toHaveLength(inputs.length);
    expect(between).toBeGreaterThan(1);
  }, 30_000);

  it('[T-P3-114] 짝짓기 색인 — rules pairDictRow(전체)와 같은 항목', () => {
    for (const kind of ['word', 'domain', 'term'] as const) for (let s = 1; s <= 100; s++) {
      const { inputs, ctx } = world(s * 104729, kind);
      const rows = inputs.map((x) => ({ itemId: x.itemId ?? null, values: x.values }));
      expect(pairRows(kind, rows, ctx.dict)).toEqual(rows.map((r) => pairDictRow({ kind, ...r }, ctx.dict).entry));
    }
  });
});
