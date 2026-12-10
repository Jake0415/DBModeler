import { describe, expect, it } from 'vitest';
import type { CheckDictEntry, CheckItem, CheckOpenItem } from '@neodb/domain';
import { checkCtxNarrower, checkItem, decompSummary, type CheckItemP } from '@neodb/rules';

/**
 * T-P3-112 — 묶음 검사 색인(checkCtxNarrower): 추린 ctx로 돌린 checkItem이 전체를 넘긴 checkItem과 문제 목록 · 순서 · 문구까지 같은지.
 * 이름 조각 · 약어를 몇 개만 써서 같은 이름 · 동음이의 · 대소문자 · 겹치는 단어 · 변경/사용 중지/삭제가 자주 나오게 한 무작위 자료(고정 씨앗).
 */
function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}
const CLASSES = [{ name: '번호', fw: '번호', group: 'g1', active: true }, { name: '금액', fw: '금액', group: 'g2', active: true }, { name: '명', fw: '명', group: 'g1', active: false }];
const GROUPS = [{ id: 'g1', name: '식별', active: true }, { id: 'g2', name: '수량', active: true }];
const TYPES = [{ ab: 'V', n: '문자', arg: 'n' as const, active: true, scope: '공통' }, { ab: 'N', n: '숫자', arg: 'p,s' as const, active: true, scope: '공통' }, { ab: 'D', n: '날짜', arg: '' as const, active: false, scope: 'ERP' }];
const SYL = ['고객', '번호', '고', '객', '금액', '명', '자', '계좌', '고객번', 'Ab', 'AB', 'ab', '기본', '대 상'];
const ABBR = ['CUST', 'CUS', 'CUSTX', 'CU', 'C', '', 'NO', 'cust', 'CUSTOM', 'AMT', 'AMTX'];
const DOMS = ['번호V20', '금액N15', '코드C2', '없음V1', ' 번호V20 '];
const KINDS = ['word', 'domain', 'term', 'entity-term', 'code'] as const;

function world(seed: number) {
  const r = rng(seed);
  const of = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const yes = (p: number) => r() < p;
  const nameOf = (kind: string) => (kind === 'domain' && yes(0.7) ? of(DOMS) : kind === 'class' ? of(['번호', '코드', '새분류']) : Array.from({ length: 1 + Math.floor(r() * 3) }, () => of(SYL)).join(''));
  const dict: CheckDictEntry[] = Array.from({ length: 30 }, (_, i) => {
    const kind = yes(0.6) ? 'word' : of(KINDS);
    return {
      id: `X-${yes(0.1) ? 0 : i}`, kind, name: kind === 'word' ? of(SYL) : nameOf(kind), abbr: of(ABBR), ver: yes(0.1) ? 0 : 1, status: of(['active', 'active', 'active', 'retired', 'archived'] as const),
      ...(yes(0.2) ? { syn: [of(SYL)] } : {}), ...(yes(0.2) ? { forbid: [of(SYL), of(SYL)] } : {}), ...(yes(0.3) ? { isFormat: true, cls: of(['번호', '금액', '']) } : {}),
    };
  });
  const item = (i: number): CheckItemP => {
    const kind = yes(0.35) ? 'word' : of([...KINDS, 'class'] as const);
    const old = yes(0.4) ? of(dict) : null;
    const name = yes(0.05) ? '' : yes(0.1) ? ` ${nameOf(kind)} ` : old && yes(0.3) ? old.name : nameOf(kind);
    return {
      key: `k${i}`, kind, name, abbr: of(ABBR), ...(old ? { id: old.id, op: of(['change', 'change', 'retire', 'delete', undefined] as const) } : yes(0.5) ? { op: 'add' as const } : {}),
      ...(yes(0.7) ? { dom: of([...DOMS, '']) } : {}), ...(yes(0.2) ? { syn: [of(SYL)] } : {}), ...(yes(0.2) ? { forbid: [of(SYL)] } : {}), ...(yes(0.3) ? { isFormat: true } : {}),
      ...(yes(0.3) ? { fw: of(['번호', '고객', '없음']), group: of(['g1', 'gX']), dg: of(['식별', '수량']) } : {}), ...(yes(0.2) ? { parts: [of(SYL), of(SYL)] } : {}),
      ...(kind === 'code' ? { vals: [{ v: '01', nm: '가' }, { v: yes(0.5) ? '01' : '2', nm: '나' }] } : {}), ...(yes(0.2) ? { codeScope: 'system' as const } : {}),
    } as CheckItemP;
  };
  const items = Array.from({ length: 25 }, (_, i) => item(i));
  const open: CheckOpenItem[] = Array.from({ length: 15 }, (_, i) => ({ doc: yes(0.3) ? null : `REQ-${i}`, item: { ...item(100 + i), name: yes(0.5) ? of(SYL) : of(items).name } as CheckItem }));
  return { dict, items, open };
}

describe('[T-P3-112] 묶음 검사 색인 — 전체를 넘긴 판정과 같다', () => {
  it('[T-P3-112][F-1016] 무작위 묶음 400벌 × 25항목 — 문제 목록 · 순서 · 문구 · 분해 결과가 같다(막음 · 경고 종류가 고루 나온다)', () => {
    const kindsSeen = new Set<string>();
    let total = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const { dict, items, open } = world(seed * 7919);
      const base = { classes: CLASSES, groups: GROUPS, types: TYPES };
      const narrow = checkCtxNarrower({ dict, open, batch: items });
      for (const x of items) {
        const self = x.id && x.op !== 'add' ? x.id : undefined;
        const full = checkItem(x, { ...base, dict, open, batch: items, self });
        expect(checkItem(x, { ...base, ...narrow(x), self }), `seed ${seed} ${JSON.stringify(x)}`).toEqual(full);
        expect(decompSummary(x, { ...base, ...narrow(x) })).toEqual(decompSummary(x, { ...base, dict, open, batch: items }));
        // 변경 원본 견줌(runChecks) — 묶음 없이도 같다
        expect(checkItem(x, { ...base, ...narrow(x), batch: [], self })).toEqual(checkItem(x, { ...base, dict, open, batch: [], self }));
        for (const p of full) kindsSeen.add(p.msg);
        total += full.length;
      }
    }
    expect(total).toBeGreaterThan(5000);
    // 색인이 고르는 줄마다 실제로 걸린 판정이 있어야 견줌이 뜻이 있다
    for (const w of ['같은 이름이 사전에 있음', '같은 이름을 신청 중', '같은 이름으로 다른 신청', '이름이 겹침', '금칙어', '비슷한 약어', '동의어', '미등록 단어', '승인 전 단어', '도메인', '형식단어로 끝나지', '분류']) expect([...kindsSeen].some((m) => m.includes(w)), w).toBe(true);
  }, 60_000);

  it('[T-P3-112][F-1016] 이름 · 약어가 모두 다른 2,000항목 — 항목마다 추린 줄이 몇 개뿐(제곱으로 돌지 않는다)', () => {
    const items: CheckItem[] = Array.from({ length: 2000 }, (_, i) => ({ key: `k${i}`, kind: 'word', op: 'add', name: `단어${i}번`, abbr: `Q${i}` }));
    const open: CheckOpenItem[] = items.map((x) => ({ doc: 'REQ-1', item: { ...x, name: `${x.name}옛` } }));
    const narrow = checkCtxNarrower({ dict: [], open, batch: items });
    expect(Math.max(...items.map((x) => { const n = narrow(x); return n.batch.length + n.open.length + n.dict.length; }))).toBeLessThanOrEqual(2);
  });
});
