import { CODE_LIMITS, attrCodeIdOf, isCodeOwnType, type DictCodeValueIn } from '@neodb/domain';
import { changeSearchNorm } from './dict-changes.js';
import { isStorableInt } from './dict-values.js';

/**
 * 표준코드 · 코드값(T-P3-901 · MD-30 ~ 33) — 코드값 검사 · 줄 입력 · 전후 비교 · 모델 컬럼 코드 그룹 후보 · 검증. 순수.
 * 화면(입력 즉시) · 신청 검사 · 반영 재검사가 같은 함수를 쓴다(checkItem의 코드 판정이 codeValueProblems를 부른다).
 */

/* ---------- 규격 ---------- */

/** 코드값이 지킬 규격 — 도메인 또는 자체 규격. fit: exact 길이 꼭 맞게 · max 길이까지 · digits 숫자만 길이까지 */
export interface CodeSpec { label: string; /** 모르면 null(길이를 보지 않는다) */ length: number | null; fit: 'exact' | 'max' | 'digits'; allowed: readonly string[] | null }
export interface CodeSpecInput {
  /** 도메인 이름 — 타입 · 길이를 모르면 이름 끝 숫자를 길이로 본다(목업) */
  dom?: string;
  domain?: { dataType?: string; length?: number | null; allowed?: string } | null;
  ownType?: string | null;
  ownLength?: number | null;
}

const size = (s: string): number => [...s].length;
const fitOf = (t: string | undefined): CodeSpec['fit'] => (t === 'VARCHAR' ? 'max' : t === 'NUMERIC' ? 'digits' : 'exact');

/** 규격이 없는 코드에 코드값을 더하거나 바꿀 때의 막는 문구 — 사전 표(dict-grid) · 엑셀 일괄 판정 · 신청 직전 검사가 같은 글(F-1184 · F-1205) */
export const CODE_NO_SPEC_WHY = '도메인도 자체 규격도 없는 코드입니다 — 사전 화면의 변경 폼에서 도메인이나 자체 규격(타입 · 길이)을 먼저 정하세요';

/** 코드에 규격 근거(도메인 · 자체 규격 타입 · 도메인 길이)가 하나라도 있나 — 모두 없으면 무규격 코드(F-1205) */
export function codeHasSpec(m: { dom?: string | null; ownType?: string | null; len?: number | null }): boolean {
  return !!((m.dom ?? '').trim() || m.ownType || m.len);
}

/** 길이도 허용값도 알 수 없으면 null */
export function codeSpecOf(x: CodeSpecInput): CodeSpec | null {
  const dom = (x.dom ?? '').trim();
  if (dom) {
    const length = x.domain?.length || Number(dom.match(/\d+$/u)?.[0] ?? 0) || null;
    const allowed = allowedValuesOf(x.domain?.allowed ?? '');
    return length || allowed ? { label: `도메인 ${dom}`, length, fit: fitOf(x.domain?.dataType), allowed } : null;
  }
  return isCodeOwnType(x.ownType) && x.ownLength ? { label: `자체 규격 ${x.ownType}(${x.ownLength})`, length: x.ownLength, fit: fitOf(x.ownType), allowed: null } : null;
}

/**
 * 도메인 허용값 글 → 값 목록. 모두 ‘값 : 이름’ 꼴이거나 영문 · 숫자 값이 둘 이상일 때만 — 범위(00~23) · 설명 글 · 일부(…)는 null(검사하지 않음).
 * 길이는 보지 않는다 — 값마다 길이가 달라도 목록이고, 길이 검사는 codeValueFits가 따로 한다.
 */
export function allowedValuesOf(raw: string): string[] | null {
  if (!raw.trim() || /[~…]/u.test(raw)) return null;
  const parts = raw.split(',').map((s) => s.trim());
  const named = parts.map((s) => s.match(/^([^\s:]+)\s*:/u)?.[1]);
  if (named.every((v): v is string => v !== undefined)) return named;
  return parts.length > 1 && parts.every((v) => /^[\w-]+$/.test(v)) ? parts : null;
}

/** 값의 길이(NUMERIC은 숫자까지)가 규격에 맞나 */
export function codeValueFits(v: string, { length: n, fit }: CodeSpec): boolean {
  if (!n) return true;
  return fit === 'exact' ? size(v) === n : size(v) <= n && (fit !== 'digits' || /^\d+$/u.test(v));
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
    const bad = filled.map((x) => x.v).filter((v) => !codeValueFits(v, spec));
    put(fit === 'exact' ? `${label} 길이 ${n}자와 다른 값` : fit === 'max' ? `${label} 길이 ${n}자를 넘는 값` : `${label}에 맞지 않는 값(숫자 ${n}자리까지)`, bad);
    if (spec.allowed) put(`${label} 허용값에 없는 값`, filled.map((x) => x.v).filter((v) => !spec.allowed!.includes(v)));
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

/** 달력에 있는 날 YYYY-MM-DD */
const isDay = (v: unknown): boolean => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
};

/** 신청 값 after.values 읽기(신청 · 반영이 같이 쓴다) — 모양이 틀리면 그 줄 번호(0부터, 목록이 아니면 -1) */
export function codeValuesFrom(raw: unknown): { ok: true; values: DictCodeValueIn[] } | { ok: false; index: number } {
  if (!Array.isArray(raw)) return { ok: false, index: -1 };
  const values: DictCodeValueIn[] = [];
  for (const [i, x] of raw.entries()) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const { value, meaning, sort = i + 1, parentValue = null, status = 'active' } = o;
    if (typeof value !== 'string' || typeof meaning !== 'string' || !isStorableInt(sort)) return { ok: false, index: i };
    if ((parentValue !== null && typeof parentValue !== 'string') || (status !== 'active' && status !== 'retired')) return { ok: false, index: i };
    const dates = Object.fromEntries((['validFrom', 'validTo'] as const).filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
    if (Object.values(dates).some((d) => d !== null && !isDay(d))) return { ok: false, index: i };
    values.push({ value: value.trim(), meaning: meaning.trim(), sort, parentValue: parentValue?.trim() || null, status, ...dates });
  }
  return { ok: true, values };
}

const STOP = /\(미사용\)\s*$/u;

/**
 * 한 줄에 하나 ‘값 이름 (미사용)’. sep ':' = ‘값 : 이름’(공통표준 보완 — 쉼표로 여럿도, 꼴이 아니면 bad).
 * base = 고치기 전 목록 — 줄에 쓰지 않는 칸(상위 값 · 유효기간)을 같은 값의 행에서 지킨다. 변경 · 보완에서는 꼭 넘긴다.
 */
export function parseCodeLines(text: string, sep: ' ' | ':' = ' ', base: readonly DictCodeValueIn[] = []): { values: DictCodeValueIn[]; bad: string[] } {
  const values: DictCodeValueIn[] = [], bad: string[] = [];
  const old = new Map(base.map((x) => [x.value, x]));
  const lines = text.split(sep === ':' ? /\n|,(?=\s*[^,:]+\s*:)/u : /\n/u).map((s) => s.trim()).filter(Boolean);
  for (const line of lines) {
    const body = line.replace(STOP, '').trim();
    const m = body.match(sep === ':' ? /^([^:]+?)\s*:\s*(.+)$/u : /^(\S+)(?:\s+(.+))?$/u);
    if (!m) { bad.push(line); continue; }
    values.push({ parentValue: null, ...old.get(m[1]!), value: m[1]!, meaning: m[2]?.trim() ?? '', sort: values.length + 1, status: STOP.test(line) ? 'retired' : 'active' });
  }
  return { values, bad };
}

type Shown = Pick<DictCodeValueIn, 'value' | 'meaning' | 'status'>;
/** 코드값 한 줄의 글 — parseCodeLines의 반대 */
export const codeValueText = (x: Shown, sep: ' ' | ':' = ' '): string =>
  `${x.value}${x.meaning ? (sep === ':' ? ` : ${x.meaning}` : ` ${x.meaning}`) : ''}${x.status === 'retired' ? ' (미사용)' : ''}`;
export const formatCodeLines = (vs: readonly Shown[], sep: ' ' | ':' = ' '): string => vs.map((x) => codeValueText(x, sep)).join('\n');

export interface CodeValueDiff { value: string; kind: 'same' | 'add' | 'edit' | 'stop'; before: DictCodeValueIn | null; after: DictCodeValueIn | null }
/** 유효기간은 새 목록이 칸을 실었을 때만 견준다(없으면 그대로 두는 것) */
const sameValue = (a: DictCodeValueIn, b: DictCodeValueIn) =>
  a.meaning === b.meaning && a.sort === b.sort && a.parentValue === b.parentValue && a.status === b.status &&
  (['validFrom', 'validTo'] as const).every((k) => b[k] === undefined || (a[k] ?? null) === b[k]);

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
  /** 용어 id → 그 용어의 지금 도메인(용어가 사전에 없으면 null) */
  term(id: string): { id: string; name: string } | null;
}

const ownText = (a: object, k: string): string => {
  const v = Object.hasOwn(a, k) ? (a as Record<string, unknown>)[k] : null;
  return typeof v === 'string' ? v : '';
};

/**
 * 속성의 코드 그룹 문제 — 사라짐 · 사용 중지(codeGone), 도메인 다름(codeDom). 용어가 연결돼 있으면(속성 `term` 칸 또는 termId) 그 용어의 지금 도메인을,
 * 아니면 속성의 dom을 견준다. 어느 쪽이든 도메인이 없으면(자체 규격 · 사라진 용어 포함) 견주지 않는다.
 */
export function attrCodeProblem(a: object, look: CodeGroupLookup, termId?: string):{ code: 'codeDom' | 'codeGone'; msg: string } | null {
  const id = attrCodeIdOf(a);
  if (!id) return null;
  const c = look.code(id);
  const fix = '다른 코드 그룹으로 바꾸거나 연결을 지우세요';
  if (!c) return { code: 'codeGone', msg: `연결한 코드 그룹이 사전에 없음(${id}) — ${fix}` };
  if (c.status !== 'active') return { code: 'codeGone', msg: `연결한 코드 그룹 ‘${c.name}’ 사용 중지 — ${fix}` };
  const term = ownText(a, 'term') || termId, dom = ownText(a, 'dom');
  const d = term ? look.term(term) : dom ? look.domain(dom) : null;
  if (!d || !c.domainId || d.id === c.domainId) return null;
  return { code: 'codeDom', msg: `용어와 코드 그룹의 도메인이 다름 — ${term ? '용어' : '속성'} ${d.name} · 코드 그룹 ${c.name}(${c.domainName ?? c.domainId})` };
}
