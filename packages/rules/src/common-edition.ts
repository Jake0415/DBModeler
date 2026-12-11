import {
  COMMON_CHANGE_NAME, COMMON_ISSUES, COMMON_KIND_NAME, COMMON_LIMITS, emptyCommonCounts,
  type ApprDictSource, type CommonCounts, type CommonCurrentItem, type CommonDeny, type CommonDiffRow, type CommonCodeValueIn, type CommonFileItem, type CommonIssue, type CommonIssueCode, type CommonValue,
  type DictCodeValueIn, type DictItemOp,
} from '@neodb/domain';
import { codeValuesDiff, codeValuesFrom, parseCodeLines } from './dict-code.js';
import { splitWords } from './word-split.js';

/**
 * 공통표준 새 판(T-P3-601 · 목업 std-common.html) — 판 비교 · 충돌 검토 · 막는 조건. 순수 함수(DB · 시각 없음).
 * 비교 · 반영은 worker가, 고르기 · 신청은 api가, 막는 문구는 화면이 같은 함수를 쓴다.
 */

/* ---------- 판 비교 ---------- */

/** 빈 글자 · 없음 · 빈 목록 · false는 같은 값, 목록은 순서를 보지 않는다 */
const norm = (v: CommonValue | undefined): string => {
  if (v === undefined || v === null || v === '' || v === false) return '';
  if (Array.isArray(v) && v.some((x) => typeof x === 'object')) return JSON.stringify(v);
  if (Array.isArray(v)) return v.length ? JSON.stringify([...(v as readonly string[])].sort()) : '';
  return String(v);
};
const nameKey = (x: { kind: string; name: string }) => `${x.kind}\u0000${x.name}`;
function group<T>(xs: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const l = m.get(key(x));
    if (l) l.push(x);
    else m.set(key(x), [x]);
  }
  return m;
}

/** 같은 종류 · 이름끼리 짝짓기 — 약어 + 사용 여부가 같은 것, 약어가 같은 것, 나머지 순(같은 이름이 둘 이상인 단어 · 다시 제정된 도메인) */
function pairItems(cur: readonly CommonCurrentItem[], file: readonly CommonFileItem[]): { of: Map<CommonFileItem, CommonCurrentItem>; left: CommonCurrentItem[] } {
  const of = new Map<CommonFileItem, CommonCurrentItem>();
  const used = new Set<CommonCurrentItem>();
  const passes: Array<(x: CommonFileItem) => string> = [(x) => `${nameKey(x)}\u0000${x.abbr}\u0000${x.retired}`, (x) => `${nameKey(x)}\u0000${x.abbr}`, nameKey];
  for (const key of passes) {
    // 남은 것끼리 열쇠가 같은 줄을 차례로 — 같은 이름이 몰려도 한 번씩만 본다
    const queue = group(cur.filter((c) => !used.has(c)), key);
    const next = new Map<string, number>();
    for (const f of file) {
      if (of.has(f)) continue;
      const k = key(f), i = next.get(k) ?? 0;
      const c = queue.get(k)?.[i];
      if (!c) continue;
      next.set(k, i + 1);
      of.set(f, c);
      used.add(c);
    }
  }
  return { of, left: cur.filter((c) => !used.has(c)) };
}

/** 코드값 목록으로 읽기 — 목록 객체 또는 ‘값 : 이름’ · ‘값 이름’ 줄 글. 원본이 상위 값을 주지 않았으면 그 칸이 없다(null = 상위 없음과 다르다). 아니면 null */
function codeList(v: CommonValue | undefined): CommonCodeValueIn[] | null {
  if (v === undefined || v === null || v === '') return [];
  const bare = ({ parentValue: _p, ...x }: DictCodeValueIn): CommonCodeValueIn => x;
  if (typeof v !== 'string') {
    const r = codeValuesFrom(v);
    const raw = v as ReadonlyArray<Partial<CommonCodeValueIn>>;
    return r.ok ? r.values.map((x, i) => (raw[i]!.parentValue === undefined ? bare(x) : x)) : null;
  }
  const r = parseCodeLines(v, v.split('\n').every((l) => !l.trim() || /^\s*[^\s:]+\s*:/u.test(l)) ? ':' : ' ');
  return r.bad.length ? null : r.values.map(bare);
}
/** 빠진 상위 값은 견줄 목록(base)의 같은 값에서, 거기도 없으면 상위 없음 */
function filled(vs: readonly CommonCodeValueIn[], base: readonly DictCodeValueIn[] = []): DictCodeValueIn[] {
  const old = new Map(base.map((x) => [x.value, x]));
  return vs.map((x) => ({ ...x, parentValue: x.parentValue === undefined ? (old.get(x.value)?.parentValue ?? null) : x.parentValue }));
}
/** 순서를 1부터 다시 매긴다 — 판마다 순번의 간격이 달라도 차례가 같으면 같다 */
const ordered = <T extends { sort: number }>(vs: readonly T[]): T[] => [...vs].sort((a, b) => a.sort - b.sort).map((x, i) => ({ ...x, sort: i + 1 }));
/** b가 준 칸만 견준다(codeValuesDiff — 유효기간, filled — 상위 값) */
const sameCodes = (a: readonly DictCodeValueIn[], b: readonly CommonCodeValueIn[]): boolean => codeValuesDiff(ordered(a), ordered(filled(b, a))).every((x) => x.kind === 'same');

/** 기관 항목과 견줄 값 — 원본이 준 칸만(용어 = 도메인 · 도메인 = 타입과 길이 · 코드 = 코드값) */
const SAME_KEYS: Readonly<Record<CommonFileItem['kind'], readonly string[]>> = { word: [], domain: ['dataType', 'length', 'scale'], term: ['domain'], code: ['values'] };
/** 값까지 같은 기관 항목이 있는가(이미 충족) — 색인을 한 번만 만든다 */
function satisfier(org: readonly CommonCurrentItem[]): (f: CommonFileItem) => boolean {
  const codes = (v: CommonValue | undefined) => {
    const l = codeList(v);
    return l ? JSON.stringify(ordered(l).map((x) => [x.value, x.meaning, x.status])) : norm(v);
  };
  // 상위 값 · 유효기간은 원본이 줬을 때만 견주므로 열쇠에 넣지 않고, 열쇠가 같은 것끼리 sameCodes로 마저 본다
  const full = (x: CommonFileItem, o: CommonCurrentItem): boolean => {
    const a = codeList(o.values.values), b = codeList(x.values.values);
    return !a || !b || sameCodes(filled(a), b);
  };
  const sig = (x: CommonFileItem, keys: readonly string[]) => JSON.stringify([x.kind, x.name, x.abbr, ...keys.map((k) => (k === 'values' ? codes(x.values[k]) : norm(x.values[k])))]);
  const index = new Map<string, Map<string, CommonCurrentItem[]>>();
  return (f) => {
    const keys = SAME_KEYS[f.kind].filter((k) => f.values[k] !== undefined);
    const id = [f.kind, ...keys].join();
    let map = index.get(id);
    if (!map) index.set(id, (map = group(org.filter((o) => o.kind === f.kind && !o.retired), (o) => sig(o, keys))));
    const hits = map.get(sig(f, keys)) ?? [];
    return keys.includes('values') ? hits.some((o) => full(f, o)) : hits.length > 0;
  };
}

/** 약어 + 파일에 있는 칸의 전후(+ 중지했던 항목이면 status). 코드값은 merge면 새 판을 얹은 목록(commonCodeValues), 아니면 두 목록 그대로 */
function changedFields(c: CommonCurrentItem, f: CommonFileItem, merge: boolean): CommonDiffRow['fields'] {
  const out: CommonDiffRow['fields'] = {};
  if (c.abbr !== f.abbr) out.abbr = { before: c.abbr, after: f.abbr };
  for (const [k, after] of Object.entries(f.values)) {
    const now = f.kind === 'code' && k === 'values' ? codeList(c.values[k]) : null;
    const b = now && codeList(after);
    if (now && b) {
      const a = filled(now);
      const next = merge ? commonCodeValues(a, b) : sameCodes(a, b) ? null : filled(b, a);
      if (next) out[k] = { before: a, after: next };
    } else if (norm(c.values[k]) !== norm(after)) out[k] = { before: c.values[k] ?? null, after };
  }
  if (c.retired && !f.retired) out.status = { before: 'retired', after: 'active' };
  return out;
}

/**
 * 지금 공통 사전(cur) ↔ 새 판 파일(file) — 바뀌는 행만(BH-std-common-037). 파일 순서, 그다음 파일에 없는 항목(missing 폐기).
 * org = 기관 항목: 값까지 같은 기관 항목이 있는 신규는 이미 충족으로 보고 뺀다(satisfied). 값이 다른 같은 이름은 행으로 남아 충돌 ①이 된다. 코드값은 codeValuesDiff로 견주고 행에는 새 판을 얹은 목록을 싣는다.
 */
export function commonDiff(cur: readonly CommonCurrentItem[], file: readonly CommonFileItem[], org: readonly CommonCurrentItem[]): { rows: CommonDiffRow[]; satisfied: number } {
  const { of, left } = pairItems(cur, file);
  const isSatisfied = satisfier(org);
  const rows: CommonDiffRow[] = [];
  let satisfied = 0;
  for (const f of file) {
    const c = of.get(f);
    const base = { kind: f.kind, name: f.name, abbr: f.abbr, missing: false, fields: {}, values: f.values };
    if (!c) {
      if (f.retired) continue;
      if (isSatisfied(f)) satisfied++;
      else rows.push({ ...base, key: `add:${f.kind}:${f.name}:${f.abbr}`, change: 'add', itemId: null, itemVer: null });
    } else if (f.retired) {
      if (!c.retired) rows.push({ ...base, key: `retire:${c.id}`, change: 'retire', itemId: c.id, itemVer: c.ver, values: {} });
    } else {
      const fields = changedFields(c, f, true);
      const values = f.kind === 'code' && fields.values ? { ...f.values, values: fields.values.after } : f.values;
      if (Object.keys(fields).length) rows.push({ ...base, key: `change:${c.id}`, change: 'change', itemId: c.id, itemVer: c.ver, fields, values });
    }
  }
  for (const c of left) if (!c.retired) rows.push({ key: `retire:${c.id}`, change: 'retire', kind: c.kind, name: c.name, abbr: c.abbr, itemId: c.id, itemVer: c.ver, missing: true, fields: {}, values: {} });
  return { rows, satisfied };
}

/**
 * 코드값 — 지금 값 + 새 판의 새 값(이름은 새 판대로, 빠진 값은 지우지 않음). 보완(supplement)이 있으면 그 목록 그대로. 바뀌는 것이 없으면 null.
 * file의 상위 값 · 유효기간: null = 없음으로 바꿈, 칸 생략 = 지금 값을 지킨다 — 원본에 그 열이 없으면 null이 아니라 생략해서 넘긴다.
 */
export function commonCodeValues(base: readonly DictCodeValueIn[], file: readonly CommonCodeValueIn[], supplement?: readonly DictCodeValueIn[]): DictCodeValueIn[] | null {
  const next = filled(file, base);
  const byValue = new Map(next.map((x) => [x.value, x]));
  const have = new Set(base.map((x) => x.value));
  const now = ordered(base);
  const over = (x: DictCodeValueIn): DictCodeValueIn => {
    const f = byValue.get(x.value);
    return f ? { ...x, ...f, sort: x.sort } : x;
  };
  const merged = supplement ?? [...now.map(over), ...next.filter((x) => !have.has(x.value))];
  const out = merged.map((x, i) => ({ ...x, sort: i + 1 }));
  return codeValuesDiff(now, out).every((x) => x.kind === 'same') ? null : out;
}

export interface CommonCompareRow { change: 'add' | 'change' | 'retire'; kind: CommonCurrentItem['kind']; id: string; name: string; fields: CommonDiffRow['fields'] }
/** 차수 사이 비교 — 보관한 두 판(dict.edition_items)을 항목 id로 */
export function commonCompare(from: readonly CommonCurrentItem[], to: readonly CommonCurrentItem[]): CommonCompareRow[] {
  const old = new Map(from.map((x) => [x.id, x]));
  const now = new Set(to.map((x) => x.id));
  const row = (x: CommonCurrentItem, change: CommonCompareRow['change'], fields: CommonDiffRow['fields'] = {}): CommonCompareRow => ({ change, kind: x.kind, id: x.id, name: x.name, fields });
  const out: CommonCompareRow[] = [];
  for (const b of to) {
    const a = old.get(b.id);
    if (!a) { out.push(row(b, 'add')); continue; }
    const fields = changedFields(a, b, false);
    if (a.name !== b.name) fields.name = { before: a.name, after: b.name };
    if (!a.retired && b.retired) out.push(row(b, 'retire', { ...fields, status: { before: 'active', after: 'retired' } }));
    else if (Object.keys(fields).length) out.push(row(b, 'change', fields));
  }
  for (const a of from) if (!now.has(a.id)) out.push(row(a, 'retire'));
  return out;
}

/* ---------- 충돌 검토(BH-std-common-038 · 054) ---------- */

/** 걸린 수 + 앞 몇 건 */
interface Hits { n: number; items: readonly CommonCurrentItem[] }
type IssueRow =Pick<CommonDiffRow, 'change' | 'kind' | 'name' | 'abbr' | 'itemId'>;
/**
 * 충돌 검토 — 기관 사전의 색인을 한 번 만들고 행마다 부른다(2만 행). org = 기관 항목(용어는 values.domain = 도메인 이름) · words = 사전 단어 이름 전부(공통 · 기관 · 새 판)
 * 모델에서 쓰는 곳 수는 여기서 세지 않는다 — 저장 · 집계에 담당 밖 모델이 섞이지 않게 응답 때 commonSeen · commonCountsSeen으로 더한다(R-28).
 */
export function commonIssuer(x: { org: readonly CommonCurrentItem[]; words: ReadonlyArray<{ name: string }> }): (r: IssueRow) => CommonIssue[] {
  const org = x.org.filter((o) => !o.retired);
  const terms = org.filter((o) => o.kind === 'term');
  const byName = group(org, nameKey);
  // 열쇠 → 이름 → 항목. 같은 이름을 뺀 적중을 전체를 훑지 않고 센다
  const named = (xs: readonly CommonCurrentItem[], key: (o: CommonCurrentItem) => string) => new Map([...group(xs, key)].map(([k, os]) => [k, { n: os.length, names: group(os, (o) => o.name) }]));
  const others = (m: ReturnType<typeof named>, key: string, name: string): Hits => {
    const g = m.get(key);
    if (!g) return { n: 0, items: [] };
    const items: CommonCurrentItem[] = [];
    for (const [k, os] of g.names) {
      if (k === name) continue;
      items.push(...os.slice(0, COMMON_LIMITS.issueItems));
      if (items.length >= COMMON_LIMITS.issueItems) break;
    }
    return { n: g.n - (g.names.get(name)?.length ?? 0), items };
  };
  const byAbbr = named(org.filter((o) => o.abbr), (o) => `${o.kind}\u0000${o.abbr}`);
  const byDomain = group(terms, (o) => norm(o.values.domain));
  const wordSet = new Set(x.words.map((w) => w.name));
  const split = (name: string) => splitWords(name, (w) => wordSet.has(w));
  const mix = (name: string) => split(name)?.sort().join('\u0000') ?? '';
  const byMix = named(terms, (o) => mix(o.name));
  const byWord = new Map<string, CommonCurrentItem[]>();
  for (const o of terms) for (const w of new Set(split(o.name) ?? [])) {
    const l = byWord.get(w);
    if (l) l.push(o);
    else byWord.set(w, [o]);
  }
  const all = (os: readonly CommonCurrentItem[] = []): Hits => ({ n: os.length, items: os });
  const issue = (code: CommonIssueCode, hits: Hits): CommonIssue => ({
    code, level: COMMON_ISSUES[code].level, n: hits.n,
    items: hits.items.slice(0, COMMON_LIMITS.issueItems).map((o) => ({ id: o.id, name: o.name, abbr: o.abbr, domain: o.kind === 'term' ? norm(o.values.domain) || null : null })),
  });
  return (r) => {
    const out: CommonIssue[] = [];
    const hit = (code: CommonIssueCode, hits: Hits) => { if (hits.n) out.push(issue(code, hits)); };
    if (r.change === 'add') {
      hit('same_name', all(byName.get(nameKey(r))));
      if (r.abbr) hit('same_abbr', others(byAbbr, `${r.kind}\u0000${r.abbr}`, r.name));
      const key = r.kind === 'term' ? mix(r.name) : '';
      if (key) hit('same_words', others(byMix, key, r.name));
    } else if (r.change === 'retire') hit('retired_used', all(r.kind === 'domain' ? byDomain.get(r.name) : r.kind === 'word' ? byWord.get(r.name) : []));
    else if (r.kind === 'domain') hit('domain_used', all(byDomain.get(r.name)));
    return out;
  };
}

/** 응답에 싣는 행 — 저장한 충돌에 보는 사람의 범위로 센 모델 사용 수(uses)를 더한다. 폐기 행이 그 범위에서 쓰이면 ④ 경고가 된다(R-28) */
export function commonSeen(r: { change: CommonDiffRow['change']; issues: readonly CommonIssue[] }, uses: number): { issues: CommonIssue[]; level: 'block' | 'warn' | null; uses: number } {
  const issues = r.issues.map((i) => (i.code === 'retired_used' && uses > 0 ? { ...i, uses } : i));
  if (r.change === 'retire' && uses > 0 && !issues.some((i) => i.code === 'retired_used')) issues.push({ code: 'retired_used', level: COMMON_ISSUES.retired_used.level, n: 0, uses, items: [] });
  return { issues, level: blocked({ issues }) ? 'block' : issues.length ? 'warn' : null, uses };
}
/** 응답에 싣는 집계 — 저장한 집계 + 저장한 충돌은 없지만 보는 사람의 범위에서 쓰이는 폐기 행. retireRows = 그 묶음의 폐기 행 전부 */
export function commonCountsSeen(counts: CommonCounts, retireRows: ReadonlyArray<{ itemId: string | null; issues: readonly CommonIssue[] }>, uses: (itemId: string) => number): CommonCounts {
  const more = retireRows.filter((r) => !r.issues.length && r.itemId !== null && uses(r.itemId) > 0).length;
  return { ...counts, warn: counts.warn + more };
}

const blocked = (r: { issues: readonly CommonIssue[] }) => r.issues.some((i) => i.level === 'block');
/** 처음에 고른 상태인가(BH-std-common-040) — 충돌이 없는 행. 파일에 없을 뿐인 항목(missing)은 원본이 덜 온 것일 수 있어 사람이 고른다 */
export const commonDefaultPick = (r: { missing: boolean; issues: readonly CommonIssue[] }): boolean => !r.missing && !blocked(r);
/** 고를 수 없는 까닭 */
export const commonPickDeny = (r: { issues: readonly CommonIssue[] }): string | null => (blocked(r) ? '기관 항목과 충돌 — DA가 먼저 정리한 뒤 고를 수 있습니다' : null);

export function commonCounts(rows: ReadonlyArray<{ change: CommonDiffRow['change']; kind: CommonDiffRow['kind']; issues: readonly CommonIssue[] }>, satisfied: number): CommonCounts {
  const c = { ...emptyCommonCounts(), satisfied };
  for (const r of rows) {
    c[r.change]++;
    c[r.kind]++;
    if (r.change === 'add' && r.kind === 'word') c.newWord++;
    if (r.change === 'add' && r.kind === 'term') c.newTerm++;
    if (r.change === 'add' && r.kind === 'domain') c.newDomain++;
    if (blocked(r)) c.block++;
    else if (r.issues.length) c.warn++;
  }
  return c;
}

/** 충돌 한 줄 글 */
export function commonIssueText(i: CommonIssue): string {
  const more = i.n > i.items.length ? ` 외 ${i.n - i.items.length}건` : '';
  const who = i.items.map((x) => `‘${x.name}’(${x.id})`).join(', ');
  const body = [who && who + more, i.uses ? `모델 ${i.uses}곳` : ''].filter(Boolean).join(' · ');
  return `${COMMON_ISSUES[i.code].label}${body ? `: ${body}` : ''}`;
}
const cell = (v: string): string => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
/** 충돌 검토 보고서(BH-std-common-055) — UTF-8 BOM, 수식으로 시작하는 값은 ' 를 붙인다 */
export function commonReportCsv(rows: ReadonlyArray<Pick<CommonDiffRow, 'change' | 'kind' | 'name' | 'itemId'> & { issues: readonly CommonIssue[] }>): string {
  const lines = [['번호', '수준', '구분', '종류', '이름', '항목 ID', '내용']];
  for (const r of rows) for (const i of r.issues) lines.push([COMMON_ISSUES[i.code].mark, i.level === 'block' ? '막음' : '경고', COMMON_CHANGE_NAME[r.change], COMMON_KIND_NAME[r.kind], r.name, r.itemId ?? '', commonIssueText(i)]);
  return String.fromCharCode(0xfeff) + lines.map((l) => `${l.map(cell).join(',')}\r\n`).join('');
}

/* ---------- 막는 조건 ---------- */

type Edition = { ver: string; round: number };
/** 올릴 수 없는 까닭 — 지금 판과 같거나 앞선 판(done) · 진행 중인 공통표준 신청(open) */
export const commonUploadDeny = (x: { ver: string; current: Edition | null; open: boolean }): 'done' | 'open' | null => (x.current && x.ver <= x.current.ver ? 'done' : x.open ? 'open' : null);
/** 제정 차수(BH-std-common-052) */
export const commonRoundProblem = (round: number, current: number): string | null => (Number.isInteger(round) && round > current ? null : `제정 차수는 지금 차수(${current}차)보다 커야 합니다`);
/** 신청할 수 없는 까닭 — blocked = 고른 행 중 충돌 · 신청 검사에서 막힌 수 */
export function commonSubmitDeny(x: { role: boolean; ver: string; round: number; current: Edition | null; open: boolean; picked: number; blocked: number }): CommonDeny | null {
  if (!x.role) return 'role';
  const up = commonUploadDeny(x);
  if (up) return up;
  if (commonRoundProblem(x.round, x.current?.round ?? 0)) return 'round';
  return !x.picked ? 'empty' : x.blocked ? 'blocked' : null;
}
/**
 * 이 신청에서 바꿀 수 없는 항목인가(F-365의 조건을 한 곳으로) — 공통 항목의 변경 · 사용 중지는 공통표준 신청(source common) 문서에서만, 그 문서에서 기관 항목은 건드리지 않는다.
 * 공통 항목의 삭제는 어디서도 못 한다(새 판의 폐기는 사용 중지). 신규는 대상이 없어 묻지 않는다.
 */
export function commonLocked(it: { op: DictItemOp; src: 'common' | 'org' | null }, source: ApprDictSource): boolean {
  if (it.op === 'add') return false;
  if (source === 'common') return it.src !== 'common' || it.op === 'delete';
  return it.src === 'common';
}
