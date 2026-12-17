import { describe, expect, it } from 'vitest';
import { decomposeName, parseDdl, type CheckCtxInput } from '@neodb/rules';
import { ddlLogical, ddlReverseCheck } from '@neodb/domain';
import { decomposeCached, decomposeIndex, nameKeys } from '../../src/common/decompose-index.js';
import { stdMarkOf } from '../../src/model-imports/ddl-upload.service.js';
import { importStdOf, stdEstOf } from '../../src/model-imports/std-est.js';

// T-P6-203 — 분해 색인(F-749 · F-1728 · F-607): 원래 decomposeName과 같은 결과 · 같은 입력을 여러 이름에 쓸 때 사전 맵 · 정렬을 되풀이하지 않는다

/** 시드 고정 난수(같은 시험 = 같은 입력) */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000);
}
const SYL = ['고', '객', '명', '부', '서', '코', '드', '번', '호', '일', '자', '금', '액', '주', '문', '상', '품', '가'];
type Entry = CheckCtxInput['dict'][number];
const entry = (i: number, name: string, abbr: string, status: string, kind = 'word'): Entry =>
  ({ id: `W-${i}`, kind, name, abbr, ver: i % 3, status, syn: [], forbid: [], isFormat: false }) as unknown as Entry;

/** 무작위 사전 — 같은 이름 여러 번(마지막 값이 이김) · 사용 중지 · 단어 아닌 항목 · 빈 이름 · 결재 중 신규 단어(같은 이름 포함) */
function randomCtx(seed: number, nWords: number, nOpen: number): CheckCtxInput {
  const r = rng(seed);
  const pickName = () => Array.from({ length: 1 + Math.floor(r() * 3) }, () => SYL[Math.floor(r() * SYL.length)]).join('');
  const dict: Entry[] = [];
  for (let i = 0; i < nWords; i++) {
    const x = r();
    dict.push(entry(i, x < 0.01 ? '' : pickName(), `A${i}`, x < 0.15 ? 'retired' : 'active', x > 0.95 ? 'term' : 'word'));
  }
  const open = Array.from({ length: nOpen }, (_, i) => ({ doc: null, item: { key: `o${i}`, kind: r() < 0.8 ? 'word' : 'term', op: r() < 0.9 ? 'add' : 'change', name: pickName(), abbr: `O${i}` } }));
  return { dict, open: open as unknown as CheckCtxInput['open'] };
}

describe('분해 색인 decomposeIndex — 원래 decomposeName(name, ctx, [])과 같은 결과', () => {
  it('[F-749][F-1728] 무작위 사전 20종 × 이름 200개 — parts · sus가 모두 같다(같은 이름 겹침 · 사용 중지 · 결재 중 단어 · 모르는 글자 포함)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const ctx = randomCtx(seed, 60, 15);
      const idx = decomposeIndex(ctx);
      const r = rng(seed * 7);
      for (let k = 0; k < 200; k++) {
        const name = Array.from({ length: 1 + Math.floor(r() * 7) }, () => (r() < 0.1 ? 'x' : SYL[Math.floor(r() * SYL.length)])).join('');
        expect(idx(name), `${seed}:${name}`).toEqual(decomposeName(name, ctx, []));
        expect(decomposeCached(name, ctx), `${seed}:${name}`).toEqual(decomposeName(name, ctx, []));
      }
    }
  });

  it('decomposeCached — 같은 ctx 객체의 dict 배열이 바뀌면 다시 만든다', () => {
    const ctx: CheckCtxInput = { dict: [entry(1, '고객', 'CUST', 'active')], open: [] };
    expect(decomposeCached('고객', ctx).parts[0]).toMatchObject({ w: '고객', abbr: 'CUST' });
    ctx.dict = [entry(2, '고객', 'CS', 'active')];
    expect(decomposeCached('고객', ctx).parts[0]).toMatchObject({ w: '고객', abbr: 'CS' });
  });
});

describe('[F-1728][F-749] 긴 논리명 — 부분 문자열을 사전 단어 길이만큼만 만든다(TP6203-01)', () => {
  const dict = [entry(1, '고객', 'CUST', 'active'), entry(2, '번호', 'NO', 'active'), entry(4, '주문상품', 'ORDPRD', 'active'), entry(5, '', 'E', 'active')]; // ver = id % 3 > 0(사용 단어)
  const open = [{ doc: null, item: { key: 'o1', kind: 'word', op: 'add', name: '가', abbr: 'GA' } }] as unknown as CheckCtxInput['open'];
  const ctx: CheckCtxInput = { dict, open };
  const long = (n: number) => Array.from({ length: n }, (_, i) => ['고객', '번호', '주문상품', '가', 'x', '명'][i % 6]).join('').slice(0, n);

  it('nameKeys — 등록 길이(0 · 1 · 2 · 4)만: 10,000자 이름에서 4n + 1개 이하(고치기 전 n(n+1)/2 ≈ 5천만)', () => {
    const name = long(10000);
    const keys = nameKeys(name, [0, 1, 2, 4]);
    expect(keys.size).toBeLessThanOrEqual(4 * name.length + 1);
    expect(keys.has('')).toBe(true);
    expect(keys.has('주문상품')).toBe(true);
    expect([...keys].every((k) => [0, 1, 2, 4].includes(k.length))).toBe(true);
  });

  it('decomposeIndex — 2,000 · 10,000자 이름의 결과가 decomposeName과 같다', () => {
    for (const n of [2000, 10000]) {
      const name = long(n);
      expect(decomposeIndex(ctx)(name)).toEqual(decomposeName(name, ctx, []));
    }
  });

  it('DDL 역검사 stdMarkOf — 긴 논리명(COMMENT 전체) 판정이 decomposeName 기준 판정과 같다', () => {
    const viaRaw = (n: string) => {
      const parts = decomposeName(n, ctx, []).parts;
      return !parts.some((p) => p.unknown) && parts.every((p) => p.ok) ? 'comb' : 'unreg';
    };
    const mark = stdMarkOf(new Set(['고객번호']), ctx);
    const comb = '고객번호주문상품'.repeat(1250); // 10,000자 · 모두 아는 단어
    for (const n of [long(2000), long(10000), comb, '고객번호']) {
      expect(mark(n), n.slice(0, 20)).toBe(n === '고객번호' ? 'ok' : viaRaw(n));
    }
    // 판정이 모두 unreg로 같아 동등성이 헛되지 않게 — 빈 이름 단어 없는 사전에서 긴 조합명은 comb
    const ctx2: CheckCtxInput = { dict: dict.slice(0, 3), open: [] };
    expect(stdMarkOf(new Set(), ctx2)(comb)).toBe('comb');
    expect(mark(long(10000))).toBe('unreg');
  });

  it('[F-1753] DDL 역검사 경로 — 긴 COMMENT(2,000자)가 파서 → ddlLogical → ddlReverseCheck 논리명으로 가서 판정 · 표준 미매핑 목록 · 개수에 그대로 반영된다', () => {
    const combName = '고객번호주문상품'.repeat(250); // 2,000자 · 모두 아는 단어(comb)
    const unregName = long(2000); // 모르는 글자 x 포함(unreg)
    const ddl = [
      'CREATE TABLE TB_A (A_NO VARCHAR2(10) PRIMARY KEY, A_COMB VARCHAR2(10), A_UNREG VARCHAR2(10), A_OK VARCHAR2(10));',
      `COMMENT ON COLUMN TB_A.A_COMB IS '${combName}';`,
      `COMMENT ON COLUMN TB_A.A_UNREG IS '${unregName}';`,
      "COMMENT ON COLUMN TB_A.A_OK IS '고객번호';",
      "COMMENT ON COLUMN TB_A.A_NO IS '고객번호';",
    ].join('\n');
    const parsed = parseDdl(ddl, 'Oracle');
    const cols = parsed.tables[0]!.columns;
    expect(cols.map((c) => ddlLogical(c).length)).toEqual([4, 2000, 2000, 4]);
    const seen: string[] = [];
    const mark = stdMarkOf(new Set(['고객번호']), ctx);
    const r = ddlReverseCheck(parsed.tables, { typeNames: ['VARCHAR2'], std: (n) => { seen.push(n); return mark(n); } });
    // 판정 함수가 받은 논리명 = COMMENT 전체(자르지 않음)
    expect(seen).toEqual(['고객번호', combName, unregName, '고객번호']);
    const std = r.items.filter((x) => x.kind === 'std_unmapped');
    expect(std.map((x) => [x.column, x.std, x.logical.length])).toEqual([['A_COMB', 'comb', 2000], ['A_UNREG', 'unreg', 2000]]);
    expect(std[0]!.logical).toBe(combName);
    expect(r.counts.std_unmapped).toBe(2);
    expect(r.stdAlign).toEqual({ columns: 2, tables: ['TB_A'] });
  });
});

describe('[F-1728][F-749] 측정 — 단어 5,000 · 고유 논리명 10,000', () => {
  const r = rng(42);
  const dict: Entry[] = [];
  const seen = new Set<string>();
  while (dict.length < 5000) {
    const n = Array.from({ length: 2 + Math.floor(r() * 2) }, () => String.fromCharCode(0xac00 + Math.floor(r() * 400))).join('');
    if (seen.has(n)) continue;
    seen.add(n);
    dict.push(entry(dict.length, n, `W${dict.length}`, 'active'));
  }
  const names = Array.from({ length: 10000 }, (_, i) => `${dict[i % 5000]!.name}${dict[(i * 7) % 5000]!.name}${i}`);
  const ctx: CheckCtxInput = { dict, open: [] };

  it('stdEstOf(계획 응답 stdEst) · importStdOf(커밋 표준 상태)가 각각 1.5초 안(고치기 전 약 4.8초 이상)', () => {
    let t = performance.now();
    const est = stdEstOf(names, new Set(), ctx, 0);
    const estMs = performance.now() - t;
    t = performance.now();
    const marks = importStdOf(names.map((logical, i) => ({ logical, phys: `C${i}` })), new Map(), ctx);
    const markMs = performance.now() - t;
    console.log(`[측정 F-1728] stdEstOf ${estMs.toFixed(0)}ms · importStdOf ${markMs.toFixed(0)}ms (단어 5,000 · 이름 10,000)`);
    expect(est.cols).toBe(10000);
    expect(Object.keys(marks)).toHaveLength(10000);
    expect(estMs).toBeLessThan(1500);
    expect(markMs).toBeLessThan(1500);
  });
});
