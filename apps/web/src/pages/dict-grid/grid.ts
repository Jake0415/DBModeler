/**
 * 직접 등록 표(SC-11 — 목업 dict-grid.html) 순수 함수: 종류별 열 · 행 상태(입력 형식) · 붙여넣기 · 행 → 바구니 행 · 기존 항목 고치기 행.
 * 규칙 검사(같은 이름 · 금칙어 · 분해 …)는 rules checkItem 포트(D-036) 몫 — 여기서는 신청 폼과 같은 입력 형식 검사(forms.ts)만.
 * 코드 · 코드값 탭과 도메인분류 탭은 P3 · 계약 없음이라 만들지 않는다.
 */
import type { DictItemDetail } from '@neodb/api-client';
import { orderRows, type BasketRow } from '../dictionary/request/basket';
import { chgFields, chgOf, type ChgField } from '../dictionary/request/change';
import { domainRow, entityRow, termRow, wordRow, type FormResult } from '../dictionary/request/forms';
import { DEFAULT_CHECK, blocking } from '../dictionary/request/check';
import { FIELD_KEY } from '../dictionary/request/submit';

export type GridKind = 'word' | 'domain' | 'term' | 'entity-term';
export const GRID_KINDS: ReadonlyArray<[GridKind, string]> = [
  ['word', '단어'],
  ['domain', '도메인'],
  ['term', '용어'],
  ['entity-term', '엔터티 용어'],
];

export interface GridCol {
  f: string;
  l: string;
  w: 'xs' | 's' | 'm' | 'l';
  mono?: boolean;
  opts?: ReadonlyArray<readonly [string, string]>;
  ph?: string;
}

/** 종류별 열(목업 COLS 283줄 — 적용 범위 열은 계약 칸이 없어 뺌) */
export const GRID_COLS: Readonly<Record<GridKind, readonly GridCol[]>> = {
  word: [
    { f: 'name', l: '단어명', w: 's' },
    { f: 'abbr', l: '영문약어명', w: 's', mono: true },
    { f: 'eng', l: '영문명', w: 'm' },
    { f: 'fmt', l: '형식단어', w: 'xs', opts: [['N', 'N'], ['Y', 'Y']] },
    { f: 'syn', l: '이음동의어', w: 'm', ph: '쉼표로 구분' },
    { f: 'forbid', l: '금칙어', w: 'm', ph: '쉼표로 구분' },
    { f: 'desc', l: '설명', w: 'l' },
  ],
  domain: [
    { f: 'group', l: '도메인그룹', w: 's' },
    { f: 'cls', l: '도메인분류', w: 's' },
    { f: 'type', l: '타입', w: 's', opts: [['', '—'], ['V', 'V 가변문자'], ['C', 'C 고정문자'], ['N', 'N 숫자'], ['D', 'D 날짜'], ['T', 'T 일시']] },
    { f: 'len', l: '길이', w: 'xs', mono: true },
    { f: 'scale', l: '소수', w: 'xs', mono: true },
    { f: 'allow', l: '허용 값', w: 'm', mono: true },
    { f: 'desc', l: '설명', w: 'l' },
  ],
  term: [
    { f: 'name', l: '용어명', w: 'm' },
    { f: 'abbr', l: '영문약어명', w: 'm', mono: true },
    { f: 'dom', l: '도메인', w: 's', mono: true },
    { f: 'desc', l: '설명', w: 'l' },
  ],
  'entity-term': [
    { f: 'name', l: '엔터티명', w: 'm' },
    { f: 'abbr', l: '영문약어명', w: 'm', mono: true },
    { f: 'desc', l: '설명', w: 'l' },
  ],
};

export interface GridRow {
  rid: string;
  v: Record<string, string>;
  /** 담김(바구니로 보냄) */
  sent?: boolean;
  /** 바구니 열기: 원래 바구니 행 키 */
  bkey?: string;
}

export interface EditRow {
  rid: string;
  item: Pick<DictItemDetail, 'id' | 'kind' | 'name' | 'ver' | 'abbr'> & { domainName?: string | null };
  fields: ChgField[];
  v: Record<string, string>;
  sent?: boolean;
}

let seq = 0;
export const newRid = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;
export const blankRow = (k: GridKind): GridRow => ({ rid: newRid(), v: k === 'word' ? { fmt: 'N' } : {} });

const DEF: Readonly<Record<string, string>> = { fmt: 'N' };
/** 빈 행 — 기본값 말고 아무것도 안 씀 */
export const isBlank = (r: GridRow) => Object.entries(r.v).every(([k, v]) => !v.trim() || DEF[k] === v);

const v = (r: GridRow, f: string) => r.v[f] ?? '';

/** 행 → 신청 폼 결과(forms.ts와 같은 검사) */
export function rowResult(k: GridKind, r: GridRow): FormResult {
  if (k === 'word') return wordRow({ name: v(r, 'name'), abbr: v(r, 'abbr'), eng: v(r, 'eng'), fmt: v(r, 'fmt') || 'N', syn: v(r, 'syn'), forbid: v(r, 'forbid'), desc: v(r, 'desc') });
  if (k === 'domain') return domainRow({ group: v(r, 'group'), cls: v(r, 'cls'), type: v(r, 'type'), len: v(r, 'len'), scale: v(r, 'scale'), allow: v(r, 'allow'), sec: '없음', desc: v(r, 'desc') });
  if (k === 'term') return termRow({ name: v(r, 'name'), abbr: v(r, 'abbr'), dom: v(r, 'dom'), desc: v(r, 'desc'), from: '직접 등록' });
  return entityRow({ name: v(r, 'name'), abbr: v(r, 'abbr'), desc: v(r, 'desc') });
}

/** 폼 칸 id → 표 열 */
const FIELD_OF: Readonly<Record<string, string>> = { 'wd-name': 'name', 'wd-abbr': 'abbr', 'dm-grp': 'group', 'dm-fw': 'cls', 'dm-len': 'len', 'tm-name': 'name', 'tm-abbr': 'abbr', 'tm-dom': 'dom', 'en-name': 'name', 'en-abbr': 'abbr' };

export type RowState = { s: 'blank' } | { s: 'sent' } | { s: 'ok' } | { s: 'err'; f: string; msg: string };

/** 행 상태 — 같은 표 안 같은 이름(신규)은 둘째부터 오류 */
export function rowStates(k: GridKind, rows: readonly GridRow[]): RowState[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    if (r.sent) return { s: 'sent' };
    if (isBlank(r)) return { s: 'blank' };
    const res = rowResult(k, r);
    if ('error' in res) return { s: 'err', f: FIELD_OF[res.field] ?? '', msg: res.error };
    if (seen.has(res.row.name)) return { s: 'err', f: k === 'domain' ? 'cls' : 'name', msg: `‘${res.row.name}’이(가) 이 표에 두 번 있습니다` };
    seen.add(res.row.name);
    return { s: 'ok' };
  });
}

/** 붙여넣기(엑셀 · 표 복사) — 고른 칸부터 오른쪽 · 아래로 채우고 모자란 행은 만든다. 마지막 빈 줄은 버린다 */
export function pasteInto(k: GridKind, rows: readonly GridRow[], row: number, col: number, text: string): { rows: GridRow[]; filled: number; lines: number } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
  const cols = GRID_COLS[k];
  const out = rows.map((r) => ({ ...r, v: { ...r.v } }));
  let filled = 0;
  lines.forEach((ln, i) => {
    const at = row + i;
    while (out.length <= at) out.push(blankRow(k));
    ln.split('\t').forEach((cell, j) => {
      const c = cols[col + j];
      if (!c) return;
      out[at]!.v[c.f] = cell.trim();
      filled++;
    });
  });
  return { rows: out, filled, lines: lines.length };
}

/** 정상 행 → 바구니 행(의존 순서) */
export function okRows(k: GridKind, rows: readonly GridRow[]): Array<{ rid: string; row: BasketRow }> {
  const st = rowStates(k, rows);
  const L: Array<{ rid: string; row: BasketRow }> = [];
  rows.forEach((r, i) => {
    if (st[i]!.s !== 'ok') return;
    const res = rowResult(k, r);
    if ('row' in res) L.push({ rid: r.rid, row: r.bkey ? { ...res.row, key: r.bkey } : res.row });
  });
  const order = orderRows(L.map((x) => x.row)).map((x) => x.key);
  return L.sort((a, b) => order.indexOf(a.row.key) - order.indexOf(b.row.key));
}

/** 기존 항목 고치기 행 */
export const editRowOf = (d: DictItemDetail): EditRow => ({ rid: newRid(), item: { id: d.id, kind: d.kind, name: d.name, ver: d.ver, abbr: d.abbr, domainName: d.relations.domain?.name ?? null }, fields: chgFields(d), v: {} });
export const editChg = (r: EditRow) => chgOf(r.fields, r.v);

/** 바구니 → 표(바구니 열기 — 추가 행만, 그 종류) */
export function rowsFromBasket(k: GridKind, items: readonly BasketRow[]): GridRow[] {
  return items
    .filter((x) => x.op === 'add' && x.kind === k)
    .map((x) => {
      const vv = x.vals ?? {};
      const o: Record<string, string> = { name: x.name, abbr: x.abbr ?? '', dom: x.dom ?? '', ...vv };
      if (k === 'domain') o.type = vv.dataType ?? '';
      return { rid: newRid(), v: o, bkey: x.key };
    });
}

/* ---------- 바구니 표(?mode=basket — 목업 loadBasket · reflect, TP2204-09) ---------- */

/** 바구니 변경 행의 편집 — 칸마다 [지금, 바꿀 값] */
export interface BkEdit {
  key: string;
  name: string;
  kind: BasketRow['kind'];
  chg: Record<string, readonly [string, string]>;
}
export const editsFromBasket = (items: readonly BasketRow[]): BkEdit[] =>
  items.filter((x) => x.op === 'change').map((x) => ({ key: x.key, name: x.name, kind: x.kind, chg: { ...(x.chg ?? {}) } }));
/** 처음 불러온 신규 행 키(이 표가 맡는 종류) — 표에서 지운 행을 바구니에서도 빼려고 */
export const addKeysOf = (items: readonly BasketRow[]): string[] => items.filter((x) => x.op === 'add' && GRID_KINDS.some(([k]) => k === x.kind)).map((x) => x.key);

/**
 * [바구니에 반영](BH-dict-grid-084) — 원래 행 키로 구분한다: 고친 정상 행은 그 항목을 바꾸고, 표에서 지우거나 비운 행은 바구니에서 빼고,
 * 오류 행은 바구니의 원래 내용을 그대로, 표에 새로 쓴 정상 행은 더한다. 변경 행은 바뀐 칸만 남기고, 바뀐 칸이 없어지면 뺀다.
 * cur = 반영하는 순간의 바구니(다른 탭이 그사이 담은 것도 그대로 둔다). 그 바구니에 없는 원래 행 키는 되살리지 않고(gone),
 * 이미 담긴 같은 이름 · 종류의 새 행은 건너뛰며(skipped), 변경 행은 칸 규칙을 어기면 앞 값을 남기고 오류(bad — 이름: 문구)로 센다(R1-06).
 */
export function reflectBasket(
  cur: readonly BasketRow[],
  rows: Readonly<Record<GridKind, readonly GridRow[]>>,
  loaded: readonly string[],
  edits: readonly BkEdit[],
): { items: BasketRow[]; changed: number; removed: number; errors: number; skipped: number; bad: string[] } {
  let items = cur.map((x) => ({ ...x }));
  let changed = 0;
  let removed = 0;
  let errors = 0;
  let skipped = 0;
  const bad: string[] = [];
  const seen = new Set<string>();
  const drop = (key: string) => {
    if (items.some((x) => x.key === key)) {
      items = items.filter((x) => x.key !== key);
      removed++;
    }
  };
  for (const [k] of GRID_KINDS) {
    const L = rows[k];
    const st = rowStates(k, L);
    L.forEach((r, i) => {
      if (r.bkey) seen.add(r.bkey);
      const s = st[i]!;
      if (s.s === 'err') return void errors++;
      if (s.s === 'blank') return r.bkey ? drop(r.bkey) : undefined;
      if (s.s !== 'ok') return;
      const res = rowResult(k, r);
      if (!('row' in res)) return;
      if (r.bkey) {
        const at = items.findIndex((x) => x.key === r.bkey);
        if (at < 0) return; // 반영 전에 다른 곳에서 빠진 행 — 되살리지 않는다
        items[at] = { ...res.row, key: r.bkey };
        changed++;
        return;
      }
      const row = res.row;
      if (items.some((x) => x.kind === row.kind && x.name.trim() === row.name.trim())) return void skipped++;
      items.push(row);
      changed++;
    });
  }
  for (const key of loaded) if (!seen.has(key)) drop(key);
  for (const e of edits) {
    const chg = Object.fromEntries(Object.entries(e.chg).filter(([, [a, b]]) => b.trim() !== a.trim()).map(([l, [a, b]]) => [l, [a, b.trim()] as const]));
    if (!Object.keys(chg).length) drop(e.key);
    else {
      const at = items.findIndex((x) => x.key === e.key);
      if (at >= 0) {
        const next = { ...items[at]!, chg };
        const fs = new Set(Object.keys(chg).map((l) => (FIELD_KEY[l] === 'description' ? 'desc' : (FIELD_KEY[l] ?? l))));
        const ps = blocking(DEFAULT_CHECK.check(next, [])).filter((p) => fs.has(p.f));
        if (ps.length) {
          errors++;
          bad.push(`${e.name}: ${ps.map((p) => p.msg).join(', ')}`);
        } else {
          items[at] = next;
          changed++;
        }
      }
    }
  }
  return { items, changed, removed, errors, skipped, bad };
}
