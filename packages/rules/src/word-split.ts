/** 이름을 아는 낱말로 남김없이 나누기(T-P3-601 — 복합어 경고 · 공통표준 단어 조합). 조각이 가장 적은 것, 같으면 앞이 긴 것. 못 나누면 null */
export function splitWords(name: string, has: (w: string, at: number) => boolean): string[] | null {
  const n = name.length;
  if (!n) return null;
  // best[i] = i부터 끝까지의 [조각 수, 첫 조각의 끝]
  const best: Array<[number, number] | null> = Array.from({ length: n + 1 }, () => null);
  best[n] = [0, n];
  for (let i = n - 1; i >= 0; i--) {
    for (let j = n; j > i; j--) {
      const t = best[j];
      if (t && (!best[i] || t[0] + 1 < best[i]![0]) && has(name.slice(i, j), i)) best[i] = [t[0] + 1, j];
    }
  }
  if (!best[0]) return null;
  const out: string[] = [];
  for (let i = 0; i < n; i = best[i]![1]) out.push(name.slice(i, best[i]![1]));
  return out;
}

/** 복합어(MD-07) — 이미 있는 낱말 둘 이상으로 나뉘면 그 조각. 1음절 조각은 우연이 많아 보지 않는다(뒤에 오는 ‘명’ · ‘자’는 예외 — 1음절 의심과 같은 기준) */
export const compoundOf = (name: string, has: (w: string) => boolean): string[] | null =>
  splitWords(name, (w, at) => w !== name && (w.length > 1 || (at > 0 && (w === '명' || w === '자'))) && has(w));
