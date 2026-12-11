import {
  COMMON_CHANGE_NAME, COMMON_ISSUES, COMMON_KIND_NAME, COMMON_LIMITS, emptyCommonCounts,
  type ApprDictSource, type CommonCounts, type CommonCurrentItem, type CommonDeny, type CommonDiffRow, type CommonFileItem, type CommonIssue, type CommonIssueCode, type CommonValue,
  type DictCodeValueIn, type DictItemOp,
} from '@neodb/domain';
import { codeValuesDiff } from './dict-code.js';
import { splitWords } from './word-split.js';

/**
 * 공통표준 새 판(T-P3-601 · 목업 std-common.html) — 판 비교 · 충돌 검토 · 막는 조건. 순수 함수(DB · 시각 없음).
 * 비교 · 반영은 worker가, 고르기 · 신청은 api가, 막는 문구는 화면이 같은 함수를 쓴다.
 */

/* ---------- 판 비교 ---------- */

/** 빈 글자 · 없음 · 빈 목록 · false는 같은 값, 목록은 순서를 보지 않는다 */
const norm = (v: CommonValue | undefined): string => {
  if (v === undefined || v === null || v === '' || v === false) return '';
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
  const byName = group(cur, nameKey);
  for (const fs of group(file, nameKey).values()) {
    const cs = byName.get(nameKey(fs[0]!)) ?? [];
    const tests: Array<(c: CommonCurrentItem, f: CommonFileItem) => boolean> = [(c, f) => c.abbr === f.abbr && c.retired === f.retired, (c, f) => c.abbr === f.abbr, () => true];
    for (const fits of tests) {
      for (const f of fs) {
        if (of.has(f)) continue;
        const c = cs.find((x) => !used.has(x) && fits(x, f));
        if (c) { of.set(f, c); used.add(c); }
      }
    }
  }
  return { of, left: cur.filter((c) => !used.has(c)) };
}

/** 약어 + 파일에 있는 칸의 전후(+ 중지했던 항목이면 status) */
function changedFields(c: CommonCurrentItem, f: CommonFileItem): CommonDiffRow['fields'] {
  const out: CommonDiffRow['fields'] = {};
  if (c.abbr !== f.abbr) out.abbr = { before: c.abbr, after: f.abbr };
  for (const [k, after] of Object.entries(f.values)) if (norm(c.values[k]) !== norm(after)) out[k] = { before: c.values[k] ?? null, after };
  if (c.retired && !f.retired) out.status = { before: 'retired', after: 'active' };
  return out;
}

/**
 * 지금 공통 사전(cur) ↔ 새 판 파일(file) — 바뀌는 행만(BH-std-common-037). 파일 순서, 그다음 파일에 없는 항목(missing 폐기).
 * org = 기관 항목: 값까지 같은 기관 항목이 있는 신규는 이미 충족으로 보고 뺀다(satisfied). 코드값은 values 칸의 글(JSON)로 견준다.
 */
export function commonDiff(cur: readonly CommonCurrentItem[], file: readonly CommonFileItem[], org: readonly CommonCurrentItem[]): { rows: CommonDiffRow[]; satisfied: number } {
  const { of, left } = pairItems(cur, file);
  const orgBy = group(org.filter((x) => !x.retired), nameKey);
  const rows: CommonDiffRow[] = [];
  let satisfied = 0;
  for (const f of file) {
    const c = of.get(f);
    const base = { kind: f.kind, name: f.name, abbr: f.abbr, missing: false, fields: {}, values: f.values };
    if (!c) {
      if (f.retired) continue;
      const same = orgBy.get(nameKey(f))?.some((o) => o.abbr === f.abbr && (f.kind !== 'term' || norm(o.values.domain) === norm(f.values.domain)));
      if (same) satisfied++;
      else rows.push({ ...base, key: `add:${f.kind}:${f.name}:${f.abbr}`, change: 'add', itemId: null, itemVer: null });
    } else if (f.retired) {
      if (!c.retired) rows.push({ ...base, key: `retire:${c.id}`, change: 'retire', itemId: c.id, itemVer: c.ver, values: {} });
    } else {
      const fields = changedFields(c, f);
      if (Object.keys(fields).length) rows.push({ ...base, key: `change:${c.id}`, change: 'change', itemId: c.id, itemVer: c.ver, fields });
    }
  }
  for (const c of left) if (!c.retired) rows.push({ key: `retire:${c.id}`, change: 'retire', kind: c.kind, name: c.name, abbr: c.abbr, itemId: c.id, itemVer: c.ver, missing: true, fields: {}, values: {} });
  return { rows, satisfied };
}

/** 코드값 — 지금 값 + 새 판의 새 값(이름은 새 판대로, 빠진 값은 지우지 않음). 보완(supplement)이 있으면 그 목록 그대로. 바뀌는 것이 없으면 null */
export function commonCodeValues(base: readonly DictCodeValueIn[], file: readonly DictCodeValueIn[], supplement?: readonly DictCodeValueIn[]): DictCodeValueIn[] | null {
  const byValue = new Map(file.map((x) => [x.value, x]));
  const have = new Set(base.map((x) => x.value));
  const merged = supplement ?? [...base.map((x) => (byValue.has(x.value) ? { ...x, meaning: byValue.get(x.value)!.meaning } : x)), ...file.filter((x) => !have.has(x.value))];
  const out = merged.map((x, i) => ({ ...x, sort: i + 1 }));
  return codeValuesDiff(base.map((x, i) => ({ ...x, sort: i + 1 })), out).every((x) => x.kind === 'same') ? null : out;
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
    const fields = changedFields(a, b);
    if (a.name !== b.name) fields.name = { before: a.name, after: b.name };
    if (!a.retired && b.retired) out.push(row(b, 'retire', { ...fields, status: { before: 'active', after: 'retired' } }));
    else if (Object.keys(fields).length) out.push(row(b, 'change', fields));
  }
  for (const a of from) if (!now.has(a.id)) out.push(row(a, 'retire'));
  return out;
}

/* ---------- 충돌 검토(BH-std-common-038 · 054) ---------- */

type IssueRow = Pick<CommonDiffRow, 'change' | 'kind' | 'name' | 'abbr' | 'itemId'>;
/**
 * 충돌 검토 — 기관 사전의 색인을 한 번 만들고 행마다 부른다(2만 행). org = 기관 항목(용어는 values.domain = 도메인 이름) · words = 사전 단어 이름 전부(공통 · 기관 · 새 판)
 * uses = 그 항목을 쓰는 모델 곳 수. 담당 밖 모델까지 모두 센 수이므로 응답에 실을 때 호출자가 볼 수 있는 범위로 다시 센다(R-28).
 */
export function commonIssuer(x: { org: readonly CommonCurrentItem[]; words: ReadonlyArray<{ name: string }>; uses: (itemId: string) => number }): (r: IssueRow) => CommonIssue[] {
  const org = x.org.filter((o) => !o.retired);
  const terms = org.filter((o) => o.kind === 'term');
  const byName = group(org, nameKey);
  const byAbbr = group(org.filter((o) => o.abbr), (o) => `${o.kind}\u0000${o.abbr}`);
  const byDomain = group(terms, (o) => norm(o.values.domain));
  const wordSet = new Set(x.words.map((w) => w.name));
  const split = (name: string) => splitWords(name, (w) => wordSet.has(w));
  const mix = (name: string) => split(name)?.sort().join('\u0000') ?? '';
  const byMix = group(terms, (o) => mix(o.name));
  const byWord = group(terms.flatMap((o) => [...new Set(split(o.name) ?? [])].map((w) => ({ w, o }))), (y) => y.w);
  const issue = (code: CommonIssueCode, hits: readonly CommonCurrentItem[], uses?: number): CommonIssue => ({
    code, level: COMMON_ISSUES[code].level, n: hits.length, ...(uses === undefined ? {} : { uses }),
    items: hits.slice(0, COMMON_LIMITS.issueItems).map((o) => ({ id: o.id, name: o.name, abbr: o.abbr, domain: o.kind === 'term' ? norm(o.values.domain) || null : null })),
  });
  return (r) => {
    const out: CommonIssue[] = [];
    if (r.change === 'add') {
      const same = byName.get(nameKey(r)) ?? [];
      if (same.length) out.push(issue('same_name', same));
      const abbr = r.abbr ? (byAbbr.get(`${r.kind}\u0000${r.abbr}`) ?? []).filter((o) => o.name !== r.name) : [];
      if (abbr.length) out.push(issue('same_abbr', abbr));
      const key = r.kind === 'term' ? mix(r.name) : '';
      const words = key ? (byMix.get(key) ?? []).filter((o) => o.name !== r.name) : [];
      if (words.length) out.push(issue('same_words', words));
    } else if (r.change === 'retire') {
      const hits = r.kind === 'domain' ? (byDomain.get(r.name) ?? []) : r.kind === 'word' ? (byWord.get(r.name) ?? []).map((y) => y.o) : [];
      const uses = r.itemId ? x.uses(r.itemId) : 0;
      if (hits.length || uses) out.push(issue('retired_used', hits, uses));
    } else if (r.kind === 'domain') {
      const hits = byDomain.get(r.name) ?? [];
      if (hits.length) out.push(issue('domain_used', hits));
    }
    return out;
  };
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
