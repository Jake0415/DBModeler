import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { classifyDictRows, domainNameOf, resumeMerged, type DictBatchCtx, type DictBatchKindR, type DictRowCurrent, type DictRowInput, type DictRowValuesR } from '@neodb/rules';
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
const DOMS = ['번호V20', '금액N15', '금액N15,2', '금액N15_2', '코드C2', '없음V1'];
const TYPES = [{ ab: 'V', n: '문자', arg: 'n' as const, active: true, scope: '공통' }, { ab: 'N', n: '숫자', arg: 'p,s' as const, active: true, scope: '공통' }];
const CLASSES = [{ name: '번호', fw: '번호', group: 'g1', active: true }, { name: '금액', fw: '금액', group: 'g1', active: true }];

function world(seed: number, kind: DictBatchKindR): { inputs: DictRowInput[]; ctx: DictBatchCtx } {
  const r = rng(seed);
  const of = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const yes = (p: number) => r() < p;
  const nm = () => Array.from({ length: 1 + Math.floor(r() * 3) }, () => of(SYL)).join('');
  const vals = (): DictRowValuesR => kind === 'code' ? { grp: of(['등급', '상태']), v: of(['1', '2', '03']), nm: of(['가', '나']) }
    : kind === 'domain' ? { dg: of(['번호', '금액', '없음']), type: of(['V', 'N', 'Z']), len: of(['10', '15', '20', '']), scale: of(['', '2']), desc: of(['', '설명']) }
      : kind === 'term' ? { name: yes(0.1) ? ` ${nm()}` : nm(), dom: of(DOMS), desc: of(['', '설명']) } : { name: yes(0.05) ? '' : nm(), abbr: of(ABBR), eng: of(['e', 'f']), desc: '' };
  // 사전에 저장된 도메인 이름 — 쉼표 · 밑줄이 섞여 계산 이름(domainNameOf)과 다를 수 있다(TP3114-02)
  const stored = (): DictRowValuesR => { const v = vals(); return kind === 'domain' ? { ...v, name: yes(0.5) ? of(DOMS) : domainNameOf(v).replace(',', of([',', '_'])) } : v; };
  const dict: CheckDictEntry[] = Array.from({ length: 30 }, (_, i) => {
    const k = yes(0.6) ? 'word' as const : of(['domain', 'term', 'code'] as const);
    return { id: `X-${i}`, kind: k, name: k === 'word' ? of(SYL) : k === 'domain' ? of(DOMS) : nm(), abbr: of(ABBR), ver: 1, status: of(['active', 'active', 'retired'] as const), ...(yes(0.2) ? { forbid: [of(yes(0.5) ? SYL : DOMS)], syn: [of(SYL)] } : {}), ...(yes(0.3) ? { isFormat: true, cls: '번호' } : {}) };
  });
  const inputs = Array.from({ length: 30 }, (_, i): DictRowInput => {
    const cur: DictRowCurrent | null = yes(0.4) && kind !== 'code' ? { id: `X-${Math.floor(r() * 30)}`, ver: 2, values: stored() } : null;
    const file = kind === 'domain' && cur && yes(0.5) ? { ...cur.values, desc: of(['', '설명']) } : vals();
    // 기준본 칸마다 파일 값 또는 지금 값 — 한쪽만 바꾼 칸은 자동 병합(three가 아니라 merged)
    const calc: DictRowValuesR = kind === 'domain' ? { ...file, name: domainNameOf(file) } : file;
    const mixed = (): DictRowValuesR => Object.fromEntries([...new Set([...Object.keys(calc), ...Object.keys(cur!.values)])].map((f) => [f, (yes(0.6) ? calc : cur!.values)[f as 'name'] ?? '']));
    // 앞 판정의 자동 병합 기록(행 three 칸)
    const col = yes(0.2) ? Object.entries(file).filter(() => yes(0.4)).map(([field, v]) => ({ field, base: '', cur: v ?? '', file: of(['', ...DOMS, ...SYL]), auto: '1' })) : null;
    return resumeMerged({
      kind, n: i + 1, r: i + 2, values: file, itemId: cur && yes(0.7) ? cur.id : null, itemVer: cur ? of([1, 2]) : null, cur, base: cur && yes(0.6) ? (yes(0.8) ? mixed() : stored()) : null,
      choice: yes(0.2) ? 'file' : null, pick: yes(0.2) ? 0 : null, fileRule: yes(0.05) ? { rule: 'X-ZERO', bad: 'name', why: '앞 0' } : null,
    }, col);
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
      for (const j of full) { seen.add(j.st).add(j.rule ?? ''); if (j.merged?.length) seen.add(`auto:${kind}`); if (j.three) seen.add(`three:${kind}`); }
    }
    for (const x of ['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'X-NAMEDUP', 'X-DUPID', 'X-ZERO', 'T-UNKWORD', 'CV-DUP', 'CV-LEN', 'auto:word', 'auto:domain', 'auto:term', 'three:word', 'three:domain', 'three:term']) expect([...seen], x).toContain(x);
  }, 60_000);

  // F-1140 뒤로 허용 기호(',' · '_')로 만든 저장 이름은 그대로 보존되어 계산 이름과 같아진다 — 계산 이름과 다른 저장 이름은 허용 기호가 아닌 것(금액N15.2)으로 본다
  it('[T-P3-114][TP3114-02] 사전에 저장된 도메인 이름이 계산 이름과 다를 때(금액N15,2 ↔ 금액N15.2) — 자동 병합이 저장된 이름으로 검사해도 전체 판정과 같다', () => {
    const file = { dg: '금액', type: 'N', len: '15', scale: '2', desc: '고친 설명' };
    const at = (name: string, desc: string) => ({ ...file, name, desc });
    const inputs: DictRowInput[] = [{ kind: 'domain', n: 1, r: 2, values: file, itemId: 'D-1', itemVer: 1, cur: { id: 'D-1', ver: 2, values: at('금액N15.2', '설명') }, base: at('금액N15,2', '설명') }];
    const ctx: DictBatchCtx = {
      dict: [
        { id: 'D-1', kind: 'domain', name: '금액N15.2', abbr: '', ver: 2, status: 'active' },
        { id: 'D-2', kind: 'domain', name: '금액N15.2', abbr: '', ver: 1, status: 'active' },
        { id: 'W-1', kind: 'word', name: '금액', abbr: 'AMT', ver: 1, status: 'active', forbid: ['금액N15.2'] },
      ],
      policy: defaultCheckPolicy(), types: TYPES, classes: CLASSES, groups: [{ id: 'g1', name: '식별', active: true }],
    };
    const full = classifyDictRows(inputs, ctx);
    expect(full[0]!.merged).toEqual([expect.objectContaining({ field: 'name', cur: '금액N15.2' })]);
    expect(full[0]!.probs?.join(' ')).toContain('같은 이름이 사전에 있음(D-2)');
    expect(judgeBatchRows(inputs, ctx)).toEqual(full);
  });

  it('[T-P3-114][TP6G6B67-01] F-1140 — 쉼표 정책에서 기존 금액N15_2 행 + 신규 금액N15,2 행을 한 묶음으로: 묶음 안 중복 검사도 보존한 이름을 키로(공용 규칙과 같은 결과)', () => {
    const file = { dg: '금액', type: 'N', len: '15', scale: '2', desc: '설명' };
    const inputs: DictRowInput[] = [
      { kind: 'domain', n: 1, r: 2, values: file, itemId: 'D-1', itemVer: 1, cur: { id: 'D-1', ver: 1, values: { ...file, name: '금액N15_2' } } },
      { kind: 'domain', n: 2, r: 3, values: file },
    ];
    const ctx: DictBatchCtx = {
      dict: [
        { id: 'D-1', kind: 'domain', name: '금액N15_2', abbr: '', ver: 1, status: 'active' },
        { id: 'W-1', kind: 'word', name: '금액', abbr: 'AMT', ver: 1, status: 'active' },
      ],
      policy: defaultCheckPolicy(), types: TYPES, classes: CLASSES, groups: [{ id: 'g1', name: '식별', active: true }],
    };
    const full = classifyDictRows(inputs, ctx);
    expect(full.map((j) => j.st)).toEqual(['same', 'new']);
    expect(full[1]!.rule).not.toBe('X-NAMEDUP');
    expect(judgeBatchRows(inputs, ctx)).toEqual(full);
  });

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
