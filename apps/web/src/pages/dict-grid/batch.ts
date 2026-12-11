/** 표의 검사(한 요청)에 함께 싣는 바구니 행 — 결과는 쓰지 않고, 표의 행이 ‘같이 신청하는 것’을 알게 한다(목업 ctxB). */
import type { BasketRow } from '../dictionary/request/basket';

/**
 * 새 분류 · 새 도메인(있는 것으로 치기) + 도메인 변경(코드값이 바뀔 규격으로 검사되게 — F-1216).
 * isBk = 바구니 표를 보는 중 — 추가 행은 이미 표에 있다. editIds = 표에서 고치는 중인 항목 — 표의 값이 바구니보다 먼저다.
 */
export function batchExtras(items: readonly BasketRow[], isBk: boolean, editIds: readonly string[]): BasketRow[] {
  return items.filter((x) => {
    if (x.kind === 'class') return x.op === 'add' && !isBk;
    if (x.kind !== 'domain') return false;
    return x.op === 'add' ? !isBk : x.op === 'change' && !!x.id && !editIds.includes(x.id);
  });
}

/** 검사 목록의 한 건 — row = 바구니 행, it = 서버로 보내는 검사 입력 */
export interface CheckEntry {
  row: Pick<BasketRow, 'kind' | 'op' | 'name'>;
  it: object & { dom?: string; name?: string };
}
const t = (s: unknown) => String(s ?? '').trim();
/** 코드 행 → 그 코드가 쓰는 도메인의 추가 · 변경 행(바꾸기 전 이름 · 바꾼 이름 모두) — 서버가 이것으로 코드값의 규격을 정한다 */
function domainsOf<T extends CheckEntry>(list: readonly T[]): (x: T) => readonly T[] {
  const byName = new Map<string, Set<T>>();
  for (const x of list) {
    if (x.row.kind !== 'domain' || (x.row.op !== 'add' && x.row.op !== 'change')) continue;
    for (const n of [t(x.it.name), t(x.row.name)]) byName.set(n, (byName.get(n) ?? new Set<T>()).add(x));
  }
  return (x) => (x.row.kind === 'code' && t(x.it.dom) ? [...(byName.get(t(x.it.dom)) ?? [])] : []);
}

/** 행마다의 검사 서명 — 같으면 앞서 받은 서버 판정이 그대로 유효하다. 코드는 그 도메인의 추가 · 변경이 바뀌어도 달라진다(TP3048-02) */
export function checkSigs(list: readonly CheckEntry[]): string[] {
  const doms = domainsOf(list);
  return list.map((x) => JSON.stringify([x.it, ...doms(x).map((d) => d.it)]));
}

/**
 * 검사 요청 나누기 — 한 요청은 max건까지. 나뉘어도 코드와 그 도메인의 추가 · 변경은 같은 요청에 싣는다(TP3048-03).
 * 그래서 도메인 행은 여러 요청에 실릴 수 있다. 나눌 필요가 없으면 순서 그대로 한 요청.
 */
export function checkChunks<T extends CheckEntry>(list: readonly T[], max: number): T[][] {
  if (list.length <= max) return list.length ? [[...list]] : [];
  const doms = domainsOf(list);
  const out: T[][] = [];
  const placed = new Set<T>();
  let cur = new Set<T>();
  for (const x of list) {
    if (placed.has(x)) continue;
    const need = [...doms(x).slice(0, max - 1), x];
    if (cur.size + need.filter((y) => !cur.has(y)).length > max) {
      out.push([...cur]);
      cur = new Set();
    }
    for (const y of need) {
      cur.add(y);
      placed.add(y);
    }
  }
  if (cur.size) out.push([...cur]);
  return out;
}
