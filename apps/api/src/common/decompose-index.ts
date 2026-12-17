import { decomposeName, type CheckCtxInput, type DecomposeResult } from '@neodb/rules';

/**
 * 같은 분해 입력(ctx)으로 이름을 여러 번 나눌 때의 색인(T-P6-203 · F-749 · F-1728 · F-607).
 * @neodb/rules decomposeName은 부를 때마다 사전 단어 맵을 새로 만들고 길이순으로 정렬한다(단어 5,000 × 이름 10,000이면 약 4.8초).
 * 결과는 그대로 두고 입력만 줄인다: 이름의 부분 문자열과 같은 이름의 단어 · 결재 중 신규 단어만 원래 순서대로 골라 넘긴다.
 * 분해는 `name.startsWith(단어, i)`로만 단어를 고르므로 이름 안에 없는 단어는 결과에 영향을 주지 않는다 — 같은 입력 순서 · 같은 마지막 값이라
 * 맵 · 정렬 결과가 원래와 같다(시험: test/common/decompose-index.test.ts가 무작위 사전으로 원래 함수와 비교).
 * extra(바구니 단어) · picked(고른 분해)는 쓰지 않는 호출(extra = [])만 대신한다.
 */
export interface DecomposeIndex {
  /** decomposeName(name, ctx, [])와 같은 결과 — 같은 이름은 한 번만 계산(돌려준 객체를 바꾸지 않는다) */
  (name: string): DecomposeResult;
}

export function decomposeIndex(ctx: CheckCtxInput): DecomposeIndex {
  const dictAt = new Map<string, number[]>();
  ctx.dict.forEach((x, i) => { if (x.kind === 'word') push(dictAt, x.name, i); });
  const open = ctx.open ?? [];
  const openAt = new Map<string, number[]>();
  open.forEach((o, i) => { if (o.item.kind === 'word' && (o.item.op ?? 'add') === 'add') push(openAt, o.item.name, i); });
  // 등록된 단어 길이만 본다 — 이름 길이 n에서 부분 문자열 n(n+1)/2개가 아니라 n × (서로 다른 단어 길이 수) 이하(TP6203-01)
  const lens = [...new Set([...dictAt.keys(), ...openAt.keys()].map((k) => k.length))];
  const memo = new Map<string, DecomposeResult>();
  return (name: string) => {
    const hit = memo.get(name);
    if (hit) return hit;
    const subs = nameKeys(name, lens);
    const pick = <T>(at: Map<string, number[]>, src: readonly T[]): T[] => {
      const idx: number[] = [];
      for (const s of subs) { const l = at.get(s); if (l) idx.push(...l); }
      return idx.sort((a, b) => a - b).map((i) => src[i]!);
    };
    const r = decomposeName(name, { ...ctx, dict: pick(dictAt, ctx.dict), open: pick(openAt, open) }, []);
    memo.set(name, r);
    return r;
  };
}

const cache = new WeakMap<CheckCtxInput, { dict: CheckCtxInput['dict']; open: CheckCtxInput['open']; fn: DecomposeIndex }>();
/** ctx 객체마다 색인을 한 번 만든다 — 같은 ctx 객체의 dict · open 배열이 바뀌면(다른 배열) 다시 만든다 */
export function decomposeCached(name: string, ctx: CheckCtxInput): DecomposeResult {
  let c = cache.get(ctx);
  if (!c || c.dict !== ctx.dict || c.open !== ctx.open) {
    c = { dict: ctx.dict, open: ctx.open, fn: decomposeIndex(ctx) };
    cache.set(ctx, c);
  }
  return c.fn(name);
}

function push(m: Map<string, number[]>, k: string, i: number): void {
  const l = m.get(k);
  if (l) l.push(i); else m.set(k, [i]);
}
/**
 * 이름의 부분 문자열 가운데 길이가 lens에 있는 것만(서로 다른 값). 다른 길이의 부분 문자열은 사전 맵에 없어 고를 단어가 없으므로
 * 결과는 모든 부분 문자열을 볼 때와 같다. 길이 0(빈 이름 단어)도 원래와 같이 넘긴다. 개수 ≤ n × lens.length + 1(TP6203-01)
 */
export function nameKeys(name: string, lens: readonly number[]): Set<string> {
  const out = new Set<string>();
  for (const len of lens) {
    if (len === 0) { out.add(''); continue; }
    for (let i = 0; i + len <= name.length; i++) out.add(name.slice(i, i + len));
  }
  return out;
}
