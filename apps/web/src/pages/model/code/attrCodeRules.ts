/** 속성 상세 ‘코드 그룹’의 순수 규칙(T-P3-903 · F-1216 · F-1217) */

/** 질의 칸의 길이 상한(계약) — 도메인 · 용어 */
const ARG_MAX = 128;
const NUL = String.fromCharCode(0);
/** 찾기 글을 질의에 실을 수 있게 — NUL을 빼고 상한에서 자른다(사용자가 입력하는 부분 일치 글) */
export const clip = (s: string, n: number) => [...s.split(NUL).join('').trim()].slice(0, n).join('').trim();

/**
 * 후보 조건 — 용어가 있으면 용어, 없으면 도메인. 모델 문서의 글은 길이 제한이 없는데, 잘라 보내면 다른 도메인을 가리킬 수 있다.
 * 그래서 상한을 넘거나 NUL이 든 글은 사전에 없는 것이다(unknown — 조건 없이 물으면 모든 코드가 나오므로 부르는 쪽이 찾기 글이 있을 때만 묻는다).
 */
export function candidateArgs(a: { term?: string | null; dom?: string | null }): { args: { term?: string; domain?: string }; unknown: boolean } {
  const term = (a.term ?? '').trim(), domain = (a.dom ?? '').trim();
  const s = term || domain;
  if (!s) return { args: {}, unknown: false };
  if (s.includes(NUL) || [...s].length > ARG_MAX) return { args: {}, unknown: true };
  return { args: term ? { term } : { domain }, unknown: false };
}

/** 연결한 코드의 이름 — 사전에서 확인했으면(look) 그 답만 믿는다: 없거나 못 보는 코드는 id. 확인 전에만 후보 캐시의 이름 */
/** 연결한 코드가 사라졌는지 — 전체 조회(look)가 없다고 했거나, 따로 확인한 결과(own — F-1233)가 사라짐이면 true */
export function codeGoneOf(id: string | null | undefined, look: { code(id: string): unknown } | null, own: boolean | undefined): boolean {
  if (!id) return false;
  return (!!look && !look.code(id)) || own === true;
}

export function linkedName(id: string, look: { code(id: string): { name: string } | null } | null, items: ReadonlyArray<{ id: string; name: string }>): string {
  if (look) return look.code(id)?.name ?? id;
  return items.find((x) => x.id === id)?.name ?? id;
}
