/** 같은 값 일괄 변경(목업 #mo-same · DX-18) — 고른 항목들의 한 칸을 같은 방식으로 바꾼다. 바뀌는 항목만 바구니에 변경으로 담긴다 */
export type SameMode = 'set' | 'pre' | 'suf' | 'rep';

export const SAME_MODES: ReadonlyArray<[SameMode, string]> = [
  ['set', '이 값으로 바꾸기'],
  ['pre', '앞에 붙이기'],
  ['suf', '뒤에 붙이기'],
  ['rep', '찾아 바꾸기'],
];

export function applySame(cur: string, mode: SameMode, find: string, v: string): string {
  if (mode === 'set') return v;
  if (mode === 'pre') return v + cur;
  if (mode === 'suf') return cur + v;
  return find ? cur.split(find).join(v) : cur;
}

export function samePreview<T extends { cur: string }>(list: readonly T[], mode: SameMode, find: string, v: string): Array<T & { next: string }> {
  return list.map((x) => ({ ...x, next: applySame(x.cur, mode, find, v) })).filter((x) => x.next !== x.cur);
}
