import { CODE_LIMITS, attrCodeIdOf, isCodeOwnType, type DictCodeValueIn } from '@neodb/domain';
import { changeSearchNorm } from './dict-changes.js';
import { isStorableInt } from './dict-values.js';

/**
 * 표준코드 · 코드값(T-P3-901 · MD-30 ~ 33) — 코드값 검사 · 줄 입력 · 전후 비교 · 모델 컬럼 코드 그룹 후보 · 검증. 순수.
 * 화면(입력 즉시) · 신청 검사 · 반영 재검사가 같은 함수를 쓴다(checkItem의 코드 판정이 codeValueProblems를 부른다).
 */

/* ---------- 규격 ---------- */

/** 코드값이 지킬 규격 — 도메인 또는 자체 규격. fit: exact 길이 꼭 맞게 · max 길이까지 · digits 숫자만 길이까지 */
export interface CodeSpec { label: string; length: number; fit: 'exact' | 'max' | 'digits'; allowed: readonly string[] | null }
export interface CodeSpecInput {
  /** 도메인 이름 — 타입 · 길이를 모르면 이름 끝 숫자를 길이로 본다(목업) */
  dom?: string;
  domain?: { dataType?: string; length?: number | null; allowed?: string } | null;
  ownType?: string | null;
  ownLength?: number | null;
}

const size = (s: string): number => [...s].length;
const fitOf = (t: string | undefined): CodeSpec['fit'] => (t === 'VARCHAR' ? 'max' : t === 'NUMERIC' ? 'digits' : 'exact');

/** 규격이 없거나 길이를 알 수 없으면 null(길이 · 허용값을 보지 않는다) */
export function codeSpecOf(x: CodeSpecInput): CodeSpec | null {
  const dom = (x.dom ?? '').trim();
  if (dom) {
    const length = x.domain?.length ?? Number(dom.match(/\d+$/u)?.[0] ?? 0);
    return length ? { label: `도메인 ${dom}`, length, fit: fitOf(x.domain?.dataType), allowed: allowedValuesOf(x.domain?.allowed ?? '', length) } : null;
  }
  return isCodeOwnType(x.ownType) && x.ownLength ? { label: `자체 규격 ${x.ownType}(${x.ownLength})`, length: x.ownLength, fit: fitOf(x.ownType), allowed: null } : null;
}

/**
 * 도메인 허용값 글 → 값 목록. ‘Y : 예, N : 아니오’ · ‘01, 02’ 꼴이고 값마다 길이가 맞을 때만 — 범위(00~23) · 설명 · 일부(…)는 null(검사하지 않음).
 */
export function allowedValuesOf(raw: string, length: number): string[] | null {
  if (!raw.trim() || /[~…]/u.test(raw)) return null;
  const vs = raw.split(',').map((s) => s.split(':')[0]!.trim());
  return vs.every((v) => /^\S+$/u.test(v) && size(v) === length) ? vs : null;
}

/* ---------- 코드값 검사 ---------- */

/** 검사할 코드값 한 줄(domain CheckItem.vals) */
export interface CodeValueRow { v: string; nm: string; parent?: string | null }

/** 코드값 목록 검사 — 막는 문구들(빈 배열 = 통과). 순서: 없음 → 중복 → 길이 → 허용값 → 빈 값 → 이름 없음 → 계층 */
export function codeValueProblems(vals: readonly CodeValueRow[], spec: CodeSpec | null): string[] {
  if (!vals.length) return ['코드값이 없음'];
  const out: string[] = [];
  const list = vals.map((x) => ({ v: String(x.v).trim(), nm: x.nm.trim(), parent: x.parent?.trim() || null }));
  const filled = list.filter((x) => x.v);
  const put = (head: string, bad: readonly string[]) => { if (bad.length) out.push(`${head}: ${bad.join(', ')}`); };

  const byValue = new Map<string, string | null>();
  const dup = new Set<string>();
  for (const x of filled) {
    if (byValue.has(x.v)) dup.add(x.v);
    else byValue.set(x.v, x.parent);
  }
  put('코드값 중복', [...dup]);
  if (spec) {
    const { label, length: n, fit } = spec;
    const bad = filled.map((x) => x.v).filter((v) => (fit === 'exact' ? size(v) !== n : size(v) > n || (fit === 'digits' && !/^\d+$/u.test(v))));
    put(fit === 'exact' ? `${label} 길이 ${n}자와 다른 값` : fit === 'max' ? `${label} 길이 ${n}자를 넘는 값` : `${label}에 맞지 않는 값(숫자 ${n}자리까지)`, bad);
    if (spec.allowed) put(`${label} 허용값에 없는 값`, filled.map((x) => x.v).filter((v) => !spec.allowed!.includes(v) && !bad.includes(v)));
  }
  if (filled.length < list.length) out.push('값이 빈 코드값이 있음');
  put('이름이 빈 코드값', filled.filter((x) => !x.nm).map((x) => x.v));
  put('상위 값이 목록에 없음', filled.filter((x) => x.parent && !byValue.has(x.parent)).map((x) => `${x.v} → ${x.parent}`));
  for (const c of cycles(byValue)) out.push(`계층 순환: ${c.join(' → ')}`);
  return out;
}

/** 값 → 상위 값에서 순환마다 하나씩(값 순서의 첫 값부터) */
function cycles(parent: ReadonlyMap<string, string | null>): string[][] {
  const done = new Set<string>();
  const out: string[][] = [];
  for (const start of parent.keys()) {
    const path = new Map<string, number>();
    let v: string | null = start;
    while (v !== null && parent.has(v) && !done.has(v) && !path.has(v)) {
      path.set(v, path.size);
      v = parent.get(v)!;
    }
    if (v !== null && path.has(v)) out.push([...[...path.keys()].slice(path.get(v)), v]);
    for (const x of path.keys()) done.add(x);
  }
  return out;
}

/* ---------- 신청 값 · 줄 입력 ---------- */

/** 신청 값 after.values 읽기(신청 · 반영이 같이 쓴다) — 모양이 틀리면 그 줄 번호(0부터, 목록이 아니면 -1) */
export function codeValuesFrom(raw: unknown): { ok: true; values: DictCodeValueIn[] } | { ok: false; index: number } {
  if (!Array.isArray(raw)) return { ok: false, index: -1 };
  const values: DictCodeValueIn[] = [];
  for (const [i, x] of raw.entries()) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const { value, meaning, sort = i + 1, parentValue = null, status = 'active' } = o;
    if (typeof value !== 'string' || typeof meaning !== 'string' || !isStorableInt(sort)) return { ok: false, index: i };
    if ((parentValue !== null && typeof parentValue !== 'string') || (status !== 'active' && status !== 'retired')) return { ok: false, index: i };
    values.push({ value: value.trim(), meaning: meaning.trim(), sort, parentValue: parentValue?.trim() || null, status });
  }
  return { ok: true, values };
}

const STOP = /\(미사용\)\s*$/u;

/** 한 줄에 하나 ‘값 이름 (미사용)’. sep ':' = ‘값 : 이름’(공통표준 보완 — 쉼표로 여럿도, 꼴이 아니면 bad) */
export function parseCodeLines(text: string, sep: ' ' | ':' = ' '): { values: DictCodeValueIn[]; bad: string[] } {
  const values: DictCodeValueIn[] = [], bad: string[] = [];
  const lines = text.split(sep === ':' ? /\n|,(?=\s*[^,:]+\s*:)/u : /\n/u).map((s) => s.trim()).filter(Boolean);
  for (const line of lines) {
    const body = line.replace(STOP, '').trim();
    const m = body.match(sep === ':' ? /^([^:]+?)\s*:\s*(.+)$/u : /^(\S+)(?:\s+(.+))?$/u);
    if (!m) { bad.push(line); continue; }
    values.push({ value: m[1]!, meaning: m[2]?.trim() ?? '', sort: values.length + 1, parentValue: null, status: STOP.test(line) ? 'retired' : 'active' });
  }
  return { values, bad };
}

type Shown = Pick<DictCodeValueIn, 'value' | 'meaning' | 'status'>;
/** 코드값 한 줄의 글 — parseCodeLines의 반대 */
export const codeValueText = (x: Shown, sep: ' ' | ':' = ' '): string =>
  `${x.value}${x.meaning ? (sep === ':' ? ` : ${x.meaning}` : ` ${x.meaning}`) : ''}${x.status === 'retired' ? ' (미사용)' : ''}`;
export const formatCodeLines = (vs: readonly Shown[], sep: ' ' | ':' = ' '): string => vs.map((x) => codeValueText(x, sep)).join('\n');

export interface CodeValueDiff { value: string; kind: 'same' | 'add' | 'edit' | 'stop'; before: DictCodeValueIn | null; after: DictCodeValueIn | null }
const sameValue = (a: DictCodeValueIn, b: DictCodeValueIn) => a.meaning === b.meaning && a.sort === b.sort && a.parentValue === b.parentValue && a.status === b.status;

/** 목록 전체의 전후 — 새 목록 순서, 그다음 목록에서 빠져 사용 중지되는 값(이미 사용 중지한 값은 말하지 않는다) */
export function codeValuesDiff(before: readonly DictCodeValueIn[], after: readonly DictCodeValueIn[]): CodeValueDiff[] {
  const old = new Map(before.map((x) => [x.value, x]));
  const now = new Set(after.map((x) => x.value));
  return [
    ...after.map((x): CodeValueDiff => {
      const b = old.get(x.value) ?? null;
      return { value: x.value, kind: !b ? 'add' : sameValue(b, x) ? 'same' : 'edit', before: b, after: x };
    }),
    ...before.filter((x) => !now.has(x.value) && x.status === 'active').map((x): CodeValueDiff => ({ value: x.value, kind: 'stop', before: x, after: null })),
  ];
}

/** 공통표준 코드값 보완(BH-std-common-014) — 같은 값 검사 + 지금 값과 같으면 막음 */
export function codeSupplementProblems(base: readonly DictCodeValueIn[], vals: readonly DictCodeValueIn[], spec: CodeSpec | null): string[] {
  const out = codeValueProblems(vals.map((x) => ({ v: x.value, nm: x.meaning, parent: x.parentValue })), spec);
  if (vals.length && codeValuesDiff(base, vals).every((x) => x.kind === 'same')) out.push('지금 코드값과 같습니다 — 소관기관 원본의 값을 더하세요');
  return out;
}

/* ---------- 모델 컬럼 코드 그룹(MD-32) ---------- */

export interface CodeGroupRow { id: string; name: string; abbr: string; status: 'active' | 'retired'; scope: 'common' | 'system'; targetSystem: string | null; domainId: string | null; domainName: string | null }
/** domain 같은 도메인 · term 용어에 연결된 코드 · other 나머지 */
export type CodeGroupMatch = 'domain' | 'term' | 'other';
const MATCH_RANK: Readonly<Record<CodeGroupMatch, number>> = { domain: 0, term: 1, other: 2 };

/**
 * 후보 — 사용 중이고 공통이거나 그 시스템의 코드만. 같은 도메인(그중 용어에 연결된 코드가 맨 앞) → 용어에 연결된 코드 → 나머지, 같은 자리는 이름 순.
 * 나머지는 찾을 때(q)나 속성에 도메인이 없을 때만 낸다.
 */
export function codeGroupCandidates<T extends CodeGroupRow>(codes: readonly T[], x: { domainId: string | null; termCodeId?: string | null; system: string; q?: string }): Array<T & { match: CodeGroupMatch }> {
  const q = changeSearchNorm(x.q ?? '');
  const rank = (c: T & { match: CodeGroupMatch }) => MATCH_RANK[c.match] * 2 + (c.id === x.termCodeId ? 0 : 1);
  return codes
    .filter((c) => c.status === 'active' && (c.scope === 'common' || c.targetSystem === x.system) && (!q || changeSearchNorm(c.name).includes(q) || changeSearchNorm(c.abbr).includes(q)))
    .map((c) => ({ ...c, match: (x.domainId && c.domainId === x.domainId ? 'domain' : c.id === x.termCodeId ? 'term' : 'other') as CodeGroupMatch }))
    .filter((c) => c.match !== 'other' || !!q || !x.domainId)
    .sort((a, b) => rank(a) - rank(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.id < b.id ? -1 : 1))
    .slice(0, CODE_LIMITS.candidates);
}

/** 모델 검증이 보는 사전 — code = 코드 id → 코드, domain = 속성의 dom(도메인 id 또는 이름) → 도메인 */
export interface CodeGroupLookup {
  code(id: string): Pick<CodeGroupRow, 'id' | 'name' | 'status' | 'domainId' | 'domainName'> | null;
  domain(dom: string): { id: string; name: string } | null;
}

/** 속성의 코드 그룹 문제 — 사라짐 · 사용 중지(codeGone), 도메인 다름(codeDom). 어느 쪽이든 도메인이 없으면(자체 규격 포함) 견주지 않는다 */
export function attrCodeProblem(a: object, look: CodeGroupLookup): { code: 'codeDom' | 'codeGone'; msg: string } | null {
  const id = attrCodeIdOf(a);
  if (!id) return null;
  const c = look.code(id);
  const fix = '다른 코드 그룹으로 바꾸거나 연결을 지우세요';
  if (!c) return { code: 'codeGone', msg: `연결한 코드 그룹이 사전에 없음(${id}) — ${fix}` };
  if (c.status !== 'active') return { code: 'codeGone', msg: `연결한 코드 그룹 ‘${c.name}’ 사용 중지 — ${fix}` };
  const dom = Object.hasOwn(a, 'dom') ? (a as { dom?: unknown }).dom : null;
  const d = typeof dom === 'string' && dom ? look.domain(dom) : null;
  if (!d || !c.domainId || d.id === c.domainId) return null;
  return { code: 'codeDom', msg: `용어와 코드 그룹의 도메인이 다름 — 속성 ${d.name} · 코드 그룹 ${c.name}(${c.domainName ?? c.domainId})` };
}
