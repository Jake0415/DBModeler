/**
 * 직접 등록 표(SC-11 — 목업 dict-grid.html) 순수 함수: 종류별 열 · 행 → 바구니 행 · 행 판정(서버 규칙 결과 + 화면 보정) · 단어 분해 · 붙여넣기 값 ·
 * 기존 항목 고치기 행(행 = 항목) · 바구니 표(열기 · 반영).
 * - 규칙 판정은 rules checkItem 하나(서버 dictionaryCheckItems — 표의 모든 행을 한 요청, D-036 · 조정자 답 A). 서버 결과가 오기 전에는 정책 칸 규칙만.
 * - 화면 보정(목업 fixTerm · fixFmt · withSel · editProbs)은 이 화면이 아는 것(표에 쓴 단어 · 목록 칸 · 바꾼 칸)으로만 고친다.
 * - 코드 · 코드값 탭(T-P3-903): 코드 행 하나(값 포함) = 바구니 1건. 값 표의 줄은 codeValues.ts.
 * - 도메인분류 탭(T-P3-048): 새 분류만 쓴다 — 고치기는 도메인 그룹 · 분류 화면에서.
 */
import { CODE_TYPE_CHOICES, DEFAULT_LOGICAL_TYPES, type CheckDictEntry, type CheckPolicy, type DictCodeValueIn } from '@neodb/domain';
import { codeValueProblems, decomposeName, parseDomName, entitySuffixes, scaleSepOf } from '@neodb/rules';
import type { DictItemDetail } from '@neodb/api-client';
import { orderRows, newRowKey, type BasketRow, type FieldChange } from '../dictionary/request/basket';
import { chgFields, SEC_OPTIONS } from '../dictionary/request/change';
import { domTextOfItem, mergeVals } from '../dictionary/request/codeForm';
import { filledCount, normVals, specOfDom, valRows, valsText, vFilled, type ValRow } from './codeValues';

export type GridKind = 'class' | 'word' | 'domain' | 'term' | 'entity-term' | 'code';
export type Mode = 'new' | 'edit' | 'basket';
export const GRID_KINDS: ReadonlyArray<[GridKind, string]> = [
  ['class', '도메인분류'],
  ['word', '단어'],
  ['domain', '도메인'],
  ['term', '용어'],
  ['entity-term', '엔터티 용어'],
  ['code', '코드 · 코드값'],
];
export const KIND_NAME: Readonly<Record<GridKind, string>> = { class: '도메인분류', word: '단어', domain: '도메인', term: '용어', 'entity-term': '엔터티 용어', code: '코드 · 코드값' };
/** ?tab= 값(목업 KINDS — entity) → 탭 */
export const tabOfParam = (s: string | null): GridKind | null => (s === 'entity' ? 'entity-term' : GRID_KINDS.some(([k]) => k === s) ? (s as GridKind) : null);

export type Lvl = 'block' | 'warn';
export interface Prob {
  f: string;
  lvl: Lvl;
  msg: string;
  rule?: string;
}

export interface GridRow {
  rid: string;
  v: Record<string, string>;
  /** 담김(바구니로 보냄) — 칸 잠금 */
  sent?: boolean;
  /** 바구니 표: 원래 바구니 행 키 */
  bkey?: string;
  /** 용어 · 엔터티: 분석한 이름(입력 400ms 뒤) */
  an?: string;
  /** 용어: 영문약어명을 직접 씀(자동 채움 멈춤) */
  abbrT?: boolean;
  /** 용어: 추천 도메인(도메인이 비었을 때) */
  dsug?: string;
  /** 용어: 바구니에서 불러올 때의 이름 · 약어 — 있으면 잠금 ‘미정’. 그 이름의 단어 조회가 끝나면 약어가 단어 조합이었는지 가리고 지운다(ldStep) */
  ld?: { name: string; abbr: string };
  /** 도메인: 바구니에서 불러올 때의 분류와 그 그룹 — 분류 목록을 못 읽어도 담겨 있던 그룹을 잃지 않게 */
  dg?: { cls: string; group: string; gid: string };
  /** 코드: 코드값 줄 */
  vals?: ValRow[];
  /** 코드: 바구니에서 불러온 코드값 — 표에 칸이 없는 상위 값 · 유효기간을 지킨다 */
  valBase?: DictCodeValueIn[];
}

/** 고칠 행(행 = 항목, 목업 editRowOf) — orig · cur = 칸 이름(EDIT_FIELDS) → 값 */
export interface EditRow {
  rid: string;
  id: string;
  k: GridKind;
  oname: string;
  ver: number;
  abbr: string;
  dom: string;
  /** 사용처 수(이 항목을 쓰는 용어 수 — 계약에 모델 사용 수 없음) */
  use: number;
  /** 단어: 이 단어를 쓰는 용어(연쇄 안내) */
  terms: Array<{ name: string; abbr: string }>;
  orig: Record<string, string>;
  cur: Record<string, string>;
  sent?: boolean;
  bkey?: string;
  /** 코드: 코드값 줄 · 지금 사전의 코드값(표에 칸이 없는 상위 값 · 유효기간을 지킨다) · 규격 글(도메인 또는 ‘자체 규격 …’) */
  vals?: ValRow[];
  valBase?: DictCodeValueIn[];
  spec?: string;
}

export interface BkSet {
  rows: Record<GridKind, GridRow[]>;
  edit: EditRow[];
  keys: string[];
  at: string;
  view: 'new' | 'edit';
  skip: number;
  /** 불러올 때 행 값 서명(원래 바구니 행 키 → rowSig) — 표에서 실제로 고친 행만 바구니에 쓴다(TPG6F04-03) */
  base?: Record<string, string>;
}

export interface GridState {
  ver: 3;
  mode: Mode;
  tab: GridKind;
  rows: Record<GridKind, GridRow[]>;
  edit: EditRow[];
  bk: BkSet | null;
}

/* ---------- 기본값 · 행 ---------- */

const DEF: Readonly<Record<GridKind, Record<string, string>>> = { class: {}, word: { fmt: 'N', scope: '공통' }, term: { scope: '공통' }, 'entity-term': { scope: '공통' }, domain: { scope: '공통' }, code: { scope: '공통', ctype: CODE_TYPE_CHOICES[0] } };
export const defOf = (k: GridKind, f: string): string | undefined => DEF[k][f];
let seq = 0;
export const newRid = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;
export const blankRow = (k: GridKind): GridRow => ({ rid: newRid(), v: { ...DEF[k] } });
export const emptyRows = (): Record<GridKind, GridRow[]> => ({ class: [], word: [], domain: [], term: [], 'entity-term': [], code: [] });
/** 직접 등록을 열면 첫 탭은 도메인분류(목업 fresh() — F-1325 · F-1236) */
export const freshState = (): GridState => ({ ver: 3, mode: 'new', tab: 'class', rows: emptyRows(), edit: [], bk: null });

/**
 * 첫 탭 규칙(F-1325 · F-1343) — 새 작업은 도메인분류(fresh)지만 고치기 표(고치기 방식 · 바구니 변경 보기)에는 도메인분류가 없다.
 * 도메인분류 탭이면: 화면을 처음 열 때(주소 탭을 적용한 뒤 · 목업 988 ~ 989)는 첫 고칠 행의 종류, 없으면 단어.
 * 사용자가 작성 방식 · 바구니 보기를 바꿀 때(목업 864 · 922)는 단어.
 */
export function editTabOf(tab: GridKind, edit: readonly EditRow[], opening: boolean): GridKind {
  if (tab !== 'class') return tab;
  return (opening ? edit[0]?.k : undefined) ?? 'word';
}
/** 탭에 맞춘 찾기 종류 값(목업 $('qk').value = S.tab — 개체용어 탭은 entity) */
export const qkOf = (tab: GridKind): string => (tab === 'entity-term' ? 'entity' : tab);

/** 화면을 처음 열 때 첫 탭을 정하는 입력 — 초기 읽기(?ids= · 바구니 표)가 모두 끝난 뒤의 값 */
export interface FirstTabIn {
  /** 최종 작성 방식(?ids= 면 고치기, 주소 mode가 그보다 우선 · 목업 979 · 985) */
  mode: Mode;
  /** 저장본의 탭(주소 탭을 적용하기 전) */
  saved: GridKind;
  /** 주소의 ?tab=(없거나 모르는 값이면 null) */
  urlTab: GridKind | null;
  /** 주소에 ?ids= 가 있었는가 */
  ids: boolean;
  /** ?ids= 로 새로 넣은 고칠 행(넣은 차례) — 저장본에 이미 있던 행은 빼고 실제로 새로 넣은 행만(목업 958 · TP4003c-R15) */
  added: readonly EditRow[];
  /** 고치기 방식의 고칠 행 전체(저장본 + 새로 넣은 행) */
  edit: readonly EditRow[];
  /** 읽은 바구니 표(바구니 열기일 때 · 못 읽었으면 null) */
  bk: Pick<BkSet, 'view' | 'edit'> | null;
  /** 읽는 사이 사용자가 고른 탭(없으면 null) — 고른 탭을 둔다(목업 930 · TP4003c-03). 바구니 변경 보기에서 도메인분류면 첫 변경 행 종류(TP4003c-R14) */
  picked: GridKind | null;
}
/**
 * 첫 탭 규칙(F-1325 · F-1343 · TP4003c-R11 · R12) — 목업 dict-grid.html 975 ~ 992를 한 번에 차례대로:
 * ① ?ids= 첫 넣은 행(없으면 고칠 행 끝) 종류, 둘 다 없고 도메인분류면 단어 ② 바구니 변경 보기에서 도메인분류면 단어(864)
 * ③ 주소 탭 ④ 고치기 표(고치기 · 바구니 변경 보기)에서 도메인분류면 첫 고칠 행 종류, 없으면 단어 ⑤ 고치기 표면 찾기 종류 = 탭.
 * 읽는 사이 사용자가 탭을 골랐으면 ①~④ 대신 그 탭 — 바구니 변경 보기에서 도메인분류면 첫 변경 행 종류, 없으면 단어(TP4003c-R14).
 * qk = null 이면 찾기 종류를 바꾸지 않는다.
 */
export function firstTabOf(x: FirstTabIn): { tab: GridKind; qk: string | null } {
  const bkEdit = x.mode === 'basket' && x.bk?.view === 'edit';
  const isEdit = x.mode === 'edit' || bkEdit;
  let tab = x.saved;
  if (x.picked) {
    tab = x.picked;
    // 고른 탭은 둔다(TP4003c-03) — 변경 보기에 보일 수 있는 탭일 때만. 변경 보기에는 도메인분류 표가 없다:
    // 바구니 변경 보기 진입 보정(목업 864 · 989)대로 첫 변경 행 종류, 없으면 단어(TP4003c-R14)
    if (bkEdit && tab === 'class') tab = x.bk?.edit[0]?.k ?? 'word';
  } else {
    if (x.ids) {
      const first = x.added[0] ?? x.edit[x.edit.length - 1];
      if (first) tab = first.k;
      else if (tab === 'class') tab = 'word';
    }
    if (bkEdit && tab === 'class') tab = 'word';
    if (x.urlTab) tab = x.urlTab;
    if (isEdit && tab === 'class') tab = ((bkEdit ? x.bk?.edit : x.edit) ?? [])[0]?.k ?? 'word';
  }
  return { tab, qk: isEdit && tab !== 'class' ? qkOf(tab) : null };
}
const t = (s: unknown) => String(s ?? '').trim();
export const split = (s: string | undefined) =>
  String(s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
/** 빈 행 — 기본값 말고 아무것도 안 씀 */
export const isEmpty = (k: GridKind, r: GridRow) => Object.entries(r.v).every(([f, v]) => !t(v) || DEF[k][f] === v) && !(k === 'code' && r.vals?.some(vFilled));
/** 영문약어명 — 대문자(정책이 소문자를 허용하지 않을 때, 목업 abbrCase) */
export const UP = (v: string) => v.toUpperCase();
/** 문제의 검수 기준 링크(목업 app.js ruleLink — ‘기준 보기’): 이름 규칙은 이름 절, 칸 규칙은 종류 · 칸. 규칙이 없으면 null */
export function ruleRefHref(rule: string | undefined): string | null {
  if (!rule) return null;
  const [k, f] = rule.split('.');
  return k === 'naming' ? '/rules?sec=naming' : `/rules?k=${k}&f=${f ?? ''}`;
}

/* ---------- 사전 지식(화면이 아는 것) ---------- */

export interface DictWord {
  abbr: string;
  /** 승인된 단어(ver > 0) */
  ok: boolean;
  id?: string;
}
export interface Lookup {
  pol: CheckPolicy;
  /** 사전 단어(찾아 둔 것 — 단어 검색) */
  words: ReadonlyMap<string, DictWord>;
  /** 단어 → 연결 도메인분류(상세 word.domainClass — 찾아 둔 것) */
  wordCls: ReadonlyMap<string, string | null>;
  /** 사전 형식단어(상세 isFormat — 찾아 둔 것) */
  fmtWords: ReadonlySet<string>;
  /** 사전 도메인 이름(찾아 둔 것) */
  domains: readonly string[];
  /** 도메인 → 그 도메인을 쓰는 용어 수(도메인 상세 relations.terms.total — 찾아 둔 것) */
  domUse: ReadonlyMap<string, number>;
  /** 사용 중 도메인분류 — 이름 · 그룹 이름(도메인 그룹 · 분류 목록). 못 읽었으면 없음(아는 도메인 이름에서 짐작) */
  classes?: ReadonlyArray<{ name: string; group: string; gid: string }>;
  /** 사용 중 도메인 그룹 — 분류의 도메인그룹 고르기 */
  groups?: ReadonlyArray<{ id: string; name: string }>;
  /** 사전 형식단어 전부(검사 문맥 · 분류의 연결 형식단어) — 못 읽었으면 찾아 둔 것(fmtWords) */
  formatWords?: readonly string[];
  /** 내 바구니(바구니 표를 열었을 때는 표에 없는 새 분류만 — 목업 bkAdds) */
  basket: readonly BasketRow[];
  /** 적용 범위 고르기(목업 SCOPES — 기관 공통 + 시스템) */
  scopes: ReadonlyArray<readonly [string, string]>;
}
const TYPES = DEFAULT_LOGICAL_TYPES.filter((x) => x.status === '사용').map((x) => ({ ab: x.ab, n: x.name, arg: x.arg, active: true, scope: x.scope }));
const parseDom = (n: string) => parseDomName(n, TYPES);
/** 도메인 이름 → 도메인분류 */
export const domClass = (n: string): string | null => parseDom(n)?.cls ?? null;
/** 사전 도메인분류 — 분류 목록에서, 못 읽었으면 아는 도메인 이름에서 */
export const liveClasses = (lk: Lookup): string[] => lk.classes?.map((c) => c.name) ?? [...new Set(lk.domains.map((d) => parseDom(d)?.cls).filter((x): x is string => !!x))].sort();
/** 행의 도메인분류가 속한 그룹(이름 · id) — 분류 목록 → 바구니의 새 분류 → 바구니에서 불러온 그룹(분류가 그대로일 때). 모르면 빈 객체(목업 dgOf) */
export const groupOfRow = (lk: Lookup, r: GridRow, newClasses: readonly GridRow[] = []): { group?: string; gid?: string } => {
  const n = t(r.v.cls);
  if (!n) return {};
  const live = lk.classes?.find((c) => c.name === n);
  if (live) return { group: live.group, gid: live.gid };
  const mine = newClasses.find((x) => t(x.v.name) === n);
  if (mine) return groupArg(lk, mine);
  const nw = bkAdds(lk, 'class').find((x) => x.name === n)?.vals;
  if (nw) return { group: nw.group, gid: nw.gid };
  return r.dg?.cls === n ? { group: r.dg.group, gid: r.dg.gid } : {};
};
/** 작성 중인 분류 행의 그룹 — 이름을 모르면 id를 이름으로 보인다 */
const groupArg = (lk: Lookup, r: GridRow): { group?: string; gid?: string } => {
  const gid = t(r.v.group);
  return gid ? { group: lk.groups?.find((g) => g.id === gid)?.name ?? gid, gid } : {};
};
const bkAdds = (lk: Lookup, k: GridKind) => lk.basket.filter((x) => x.kind === k && x.op === 'add' && t(x.name));

/* ---------- 단어 분해(목업 decomp — 표에 쓴 단어도 안다, 약어 없이 쓴 단어도 조각으로) ---------- */

export interface Part {
  w: string;
  abbr?: string;
  ok?: boolean;
  nw?: boolean;
  unknown?: boolean;
}
/** 단어 검색이 실패한 검색어를 다시 묻기까지 기다리는 시간(ms) — 그 안의 표 입력은 같은 검색어를 다시 보내지 않는다(F-715 · TPG6F04-R4-04) */
export const WORD_RETRY_MS = 1000;
/** 표에 쓴 단어 — 이름 → 약어(빈 약어 포함) */
export function batchWords(words: readonly GridRow[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of words) {
    const n = t(r.v.name);
    if (n) m.set(n, UP(t(r.v.abbr)));
  }
  return m;
}
export function decomp(name: string, bw: ReadonlyMap<string, string>, lk: Lookup): Part[] {
  const dict = [...lk.words].map(([w, x], i) => ({ id: x.id ?? `w${i}`, kind: 'word' as const, name: w, abbr: x.abbr, ver: x.ok ? 1 : 0, status: 'active' as const }));
  const extra = [...bw].filter(([, a]) => a).map(([w, a]) => ({ kind: 'word' as const, name: w, abbr: a }));
  const keys = [...bw.keys()].sort((a, b) => b.length - a.length);
  const out: Part[] = [];
  for (const p of decomposeName(name, { dict, batch: extra }, extra).parts as Part[]) {
    if (!p.unknown) {
      // 목업 decomp(dict-grid.html 228): 약어를 쓴 표 단어 > 승인된 사전 단어 > 약어 없이 쓴 표 단어(F-719)
      const ba = bw.get(p.w);
      const useBatch = ba !== undefined && (ba !== '' || p.ok === false);
      out.push(useBatch ? { w: p.w, abbr: ba, ok: true, nw: true } : { w: p.w, abbr: p.abbr, ok: p.ok !== false });
      continue;
    }
    let i = 0;
    let unk = '';
    const s = p.w;
    while (i < s.length) {
      const k = keys.find((w) => s.startsWith(w, i));
      if (k) {
        if (unk) out.push({ w: unk, unknown: true });
        unk = '';
        out.push({ w: k, abbr: bw.get(k) ?? '', ok: true, nw: true });
        i += k.length;
      } else unk += s[i++];
    }
    if (unk) out.push({ w: unk, unknown: true });
  }
  return out;
}
export const abbrOf = (parts: readonly Part[], sep: string) => parts.map((p) => p.abbr || '?').join(sep);
/** 조각(decomp)의 모르는 부분을 사전에서 찾을 검색어 — 자리마다 앞 2글자 · 1글자(앞부분 일치로 찾는다) */
export function fragsOf(parts: readonly Part[]): string[] {
  const out = new Set<string>();
  for (const p of parts) if (p.unknown) for (let i = 0; i < p.w.length; i++) [p.w.slice(i, i + 2), p.w.slice(i, i + 1)].forEach((x) => x && out.add(x));
  return [...out];
}
/** 이름의 단어를 모두 알려면 찾아야 하는 검색어 — 모두 성공으로 끝나야 그 이름의 단어 조합을 믿을 수 있다 */
export const lookupKeys = (name: string, bw: ReadonlyMap<string, string>, lk: Lookup): string[] => fragsOf(decomp(name, bw, lk));
const NO_KEYS: ReadonlySet<string> = new Set();
const NO_WORDS: ReadonlyMap<string, string> = new Map();
/**
 * ‘불러온 이름’(ld)의 단어 조회 대상 — **표의 단어를 빼고** 사전만으로 분해한 모르는 조각의 검색어(R4-01).
 * 단어 탭에 쓰는 단어가 분해 결과를 바꿔도 조회 대상은 그대로다 — 이 검색어가 모두 성공으로 끝나야 판별한다.
 */
export const ldKeys = (name: string, lk: Lookup): string[] => fragsOf(decomp(name, NO_WORDS, lk));
/** 판별에 쓰는 표 단어 — 약어가 빈 단어 행은 ‘아는 단어’로 치지 않는다(사전 값이 있으면 사전 값, 없으면 모르는 조각 — R4-01) */
const abbrWords = (bw: ReadonlyMap<string, string>): ReadonlyMap<string, string> => new Map([...bw].filter(([, a]) => a));
/**
 * 불러온 용어 행(ld)의 약어 잠금 판별(목업 856 ~ 857 — 불러온 약어가 단어 조합과 같으면 이름을 따라가고, 다르면 직접 넣은 값이라 잠근다).
 * 목업은 단어를 바로 알지만 여기서는 단어 조회가 늦게 끝난다 — **‘불러온 이름’의 단어 조회가 성공으로 끝났을 때 한 번**, 불러온 값으로 정한다(R3-01).
 * 행이 그 사이 바뀌었는지는 보지 않는다. looked = 성공으로 끝난 단어 검색어.
 * 조회가 끝났는지는 표의 단어를 뺀 조회 대상(ldKeys)으로 본다 — 단어 탭에 같은 단어를 써도 미정이 풀리지 않는다(R4-01).
 * 견주는 자동값은 표 단어(약어가 있는 행만) + 사전의 단어 조합이다.
 * none = 불러온 행이 아님(판별이 끝남) · wait = 미정(조회 전 · 조회 실패 — 약어를 건드리지도 잠그지도 않는다) · auto = 따라간다 · lock = 잠근다
 */
export type LdStep = 'none' | 'wait' | 'auto' | 'lock';
export function ldStep(r: GridRow, bw: ReadonlyMap<string, string>, lk: Lookup, sep: string, looked: ReadonlySet<string> = NO_KEYS): LdStep {
  if (!r.ld) return 'none';
  if (ldKeys(r.ld.name, lk).some((x) => !looked.has(x))) return 'wait';
  // 견주는 자동값(표 단어를 넣은 분해)의 모르는 조각도 조회가 성공으로 끝나야 판별한다 — 그 조각만 실패하면 ‘?’와 견줘 잠그지 않는다(F-720)
  if (ldCmpKeys(r.ld.name, bw, lk).some((x) => !looked.has(x))) return 'wait';
  return r.ld.abbr === abbrOf(decomp(r.ld.name, abbrWords(bw), lk), sep) ? 'auto' : 'lock';
}
/** 불러온 이름을 견주는 자동값으로 분해할 때(표 단어 — 약어가 있는 행만 + 사전) 남는 모르는 조각의 검색어(F-720) */
export const ldCmpKeys = (name: string, bw: ReadonlyMap<string, string>, lk: Lookup): string[] => fragsOf(decomp(name, abbrWords(bw), lk));
/**
 * 바구니에서 새로 불러온 용어 행을 ‘미정’으로 만든다(rowFromItem 전용) — 약어가 있으면 지금 이름 · 약어를 ‘불러온 값’(ld)으로 적는다(값은 바꾸지 않는다).
 * 저장본을 읽을 때는 쓰지 않는다 — 저장본의 abbrT · ld를 그대로 믿는다(R3-02).
 */
export function relock(r: GridRow): GridRow {
  if (!r.bkey || r.ld || !r.v.abbr) return r;
  const { abbrT: _locked, ...rest } = r;
  return { ...rest, ld: { name: t(r.v.name), abbr: r.v.abbr } };
}
/**
 * 용어 약어 자동 채움(목업 compute 429) — 넣을 값, null이면 건드리지 않는다.
 * 직접 쓴 약어(abbrT) · 미정(wait) · 잠금으로 판별된 행(lock)은 그대로. 따라감으로 판별됐어도 이름이 불러온 그대로면 다시 쓰지 않는다(손대지 않은 행은 값이 바뀌지 않는다).
 * 그 밖에는 분석이 끝난 이름의 단어 조합 — 이름이 바뀔 때마다(원래 이름으로 돌아올 때 포함) 다시 넣는다.
 */
export function autoAbbr(r: GridRow, bw: ReadonlyMap<string, string>, lk: Lookup, sep: string, looked: ReadonlySet<string> = NO_KEYS): string | null {
  if (r.abbrT) return null;
  const nm = t(r.v.name);
  const step = ldStep(r, bw, lk, sep, looked);
  if (step === 'wait' || step === 'lock') return null;
  if (step === 'auto' && nm === r.ld!.name) return null;
  if (!nm) return '';
  if (r.an !== nm) return null;
  return abbrOf(decomp(nm, bw, lk), sep);
}
/** 엔터티 분류어(정책) — 이름 끝 */
export function entSuffix(name: string, pol: CheckPolicy): { w: string; a: string } | null {
  const n = t(name);
  return entitySuffixes(pol).find((x) => n.endsWith(x.w) && n.length > x.w.length) ?? null;
}
export function entAbbr(name: string, bw: ReadonlyMap<string, string>, lk: Lookup): string {
  const n = t(name);
  if (!n) return '';
  const m = entSuffix(n, lk.pol);
  const sep = lk.pol.naming.sep;
  return abbrOf(decomp(m ? n.slice(0, -m.w.length) : n, bw, lk), sep) + (m ? sep + m.a : '');
}
/** 분석할 이름(엔터티는 분류어를 뗀 앞부분) */
export const headOf = (k: GridKind, name: string, pol: CheckPolicy) => {
  const m = k === 'entity-term' ? entSuffix(name, pol) : null;
  return m ? t(name).slice(0, -m.w.length) : t(name);
};

/* ---------- 도메인 칸(목업 domName · physOf) ---------- */

const PHYS: Readonly<Record<string, string>> = { C: 'CHAR', V: 'VARCHAR2', N: 'NUMBER', D: 'DATE', T: 'TIMESTAMP' };
/** 소수점 기호는 검수 기준(pol)을 따른다 */
export function domName(v: Record<string, string>, pol?: Pick<CheckPolicy, 'naming'>): string {
  const ty = v.ty ?? '';
  if (!t(v.cls) && !ty) return '';
  return t(v.cls) + ty + ('CVN'.includes(ty || 'x') || !ty ? t(v.len) : '') + (ty === 'N' && t(v.sc) ? `${scaleSepOf(pol)}${t(v.sc)}` : '');
}
export function physOf(v: Record<string, string>): string {
  const ty = v.ty ?? '';
  if (!ty) return '';
  if (ty === 'D' || ty === 'T') return PHYS[ty]!;
  return `${PHYS[ty]}(${t(v.len) || '?'}${ty === 'N' && t(v.sc) ? `,${t(v.sc)}` : ''})`;
}

/* ---------- 열 ---------- */

export type Opt = readonly [string, string];
export interface GridCol {
  f: string;
  l: string;
  w: 'xs' | 's' | 'm' | 'l';
  mono?: boolean;
  /** 영문약어명 — 대문자 */
  up?: boolean;
  /** 짧은 목록(select) */
  sel?: boolean;
  /** 목록에 없는 값도 규칙 검사가 짚는다(‘선택할 수 없는 값’으로 덮지 않음) */
  rule?: boolean;
  /** 긴 목록 — 입력 + datalist(이름을 쳐서 고름 · 목업 C3) */
  cb?: boolean;
  opts?: (r: GridRow | EditRow | null) => Opt[];
  /** 자동 칸(입력 없음) */
  calc?: (r: GridRow) => string;
  /** 흐린 칸 */
  dis?: (r: GridRow) => boolean;
  ph?: string;
  /** 도메인 목록(datalist) — 코드는 코드 · 여부 · 구분 도메인만(dl-cdom) */
  list?: true | 'dl-cdom';
  /** 이 열에 보일 문제 칸(rules f) */
  pf?: string[];
  /** 고치기 열: 문제 칸 이름 */
  key?: string;
}
const SEC_NEW: Opt[] = [['', '없음'], ...SEC_OPTIONS.slice(1).map((s) => [s, s] as const)];
const TY_OPTS: Opt[] = [
  ['', '—'],
  ['V', 'V 가변문자'],
  ['C', 'C 고정문자'],
  ['N', 'N 숫자'],
  ['D', 'D 날짜'],
  ['T', 'T 일시'],
];
const YN: Opt[] = [
  ['N', 'N'],
  ['Y', 'Y'],
];
export interface ColCtx {
  lk: Lookup;
  rows: Record<GridKind, GridRow[]>;
}
const scopeCol = (c: ColCtx): GridCol => ({ f: 'scope', l: '적용 범위', cb: true, w: 's', opts: () => c.lk.scopes.map(([a, b]) => [a, b] as const) });
/** 코드의 적용 범위 값 — 공통 또는 시스템(어느 시스템인지는 ‘대상 시스템’ 칸) */
const COMMON = '공통';
const SYS = '시스템';
const CODE_SCOPES: Opt[] = [
  [COMMON, COMMON],
  [SYS, SYS],
];
const sysOpts = (c: ColCtx): Opt[] => [['', '선택'], ...c.lk.scopes.filter(([a]) => a !== COMMON).map(([a, b]) => [a, b] as const)];
/** 도메인분류 고르기 — 사전 분류 + 바구니에 담은 새 분류(목업 cls opts) */
function clsOpts(c: ColCtx): Opt[] {
  const live = liveClasses(c.lk);
  const mine = c.rows.class.map((r) => t(r.v.name)).filter((n) => n && !live.includes(n));
  const bk = [...bkAdds(c.lk, 'class').map((x) => x.name), ...bkAdds(c.lk, 'domain').map((x) => parseDom(x.name)?.cls ?? x.vals?.cls ?? '')].filter((n) => n && !live.includes(n) && !mine.includes(n));
  return [['', '선택'], ...live.map((n) => [n, n] as const), ...[...new Set(mine)].map((n) => [n, `${n} (작성 중)`] as const), ...[...new Set(bk)].map((n) => [n, `${n} (바구니)`] as const)];
}
/** 연결 형식단어 고르기 — 사전 형식단어 + 단어 탭에서 형식단어 Y로 쓰는 단어 */
function fwOpts(c: ColCtx): Opt[] {
  const live = [...new Set(c.lk.formatWords ?? c.lk.fmtWords)].sort((a, b) => a.localeCompare(b, 'ko'));
  const mine = [...new Set(c.rows.word.filter((r) => r.v.fmt === 'Y').map((r) => t(r.v.name)))].filter((w) => w && !live.includes(w));
  return [['', '선택'], ...live.map((w) => [w, w] as const), ...mine.map((w) => [w, `${w} (작성 중)`] as const)];
}
export function colsOf(k: GridKind, c: ColCtx): GridCol[] {
  const bw = batchWords(c.rows.word);
  if (k === 'class')
    return [
      { f: 'name', l: '분류명', w: 's' },
      { f: 'group', l: '도메인그룹', cb: true, w: 's', opts: () => [['', '선택'], ...(c.lk.groups ?? []).map((g) => [g.id, g.name] as const)] },
      { f: 'fw', l: '연결 형식단어', cb: true, rule: true, w: 's', opts: () => fwOpts(c) },
      { f: 'desc', l: '설명', w: 'l' },
    ];
  if (k === 'word')
    return [
      { f: 'name', l: '단어명', w: 's' },
      { f: 'abbr', l: '영문약어명', w: 's', mono: true, up: true },
      { f: 'eng', l: '영문명', w: 'm' },
      { f: 'fmt', l: '형식단어', sel: true, w: 'xs', opts: () => YN },
      { f: 'syn', l: '이음동의어', w: 'm', ph: '쉼표로 구분' },
      { f: 'forbid', l: '금칙어', w: 'm', pf: ['syn'], ph: '쉼표로 구분' },
      scopeCol(c),
      { f: 'desc', l: '설명', w: 'l' },
    ];
  if (k === 'domain')
    return [
      { f: 'cls', l: '도메인분류', cb: true, w: 's', pf: [], opts: () => clsOpts(c) },
      { f: 'ty', l: '타입', sel: true, w: 's', opts: () => TY_OPTS },
      { f: 'len', l: '길이', w: 'xs', mono: true, dis: (r) => r.v.ty === 'D' || r.v.ty === 'T' },
      { f: 'sc', l: '소수점', w: 'xs', mono: true, dis: (r) => r.v.ty !== 'N' },
      { f: 'name', l: '도메인명', calc: (r) => domName(r.v, c.lk.pol), w: 's', mono: true },
      { f: 'phys', l: '물리 타입', calc: (r) => physOf(r.v), w: 's', mono: true },
      { f: 'dg', l: '도메인그룹', calc: (r) => groupOfRow(c.lk, r, c.rows.class).group ?? '', w: 's' },
      { f: 'allow', l: '허용 값', w: 'm', mono: true },
      { f: 'sec', l: '보안 속성', sel: true, w: 's', opts: () => SEC_NEW },
      scopeCol(c),
      { f: 'desc', l: '설명', w: 'l' },
    ];
  if (k === 'term')
    return [
      { f: 'name', l: '용어명', w: 'm' },
      { f: 'abbr', l: '영문약어명', w: 'm', mono: true, up: true, ph: '용어명에서 자동' },
      { f: 'dom', l: '도메인', w: 's', list: true },
      { f: 'eng', l: '영문명', w: 'm' },
      scopeCol(c),
      { f: 'desc', l: '설명', w: 'l' },
    ];
  if (k === 'code')
    return [
      { f: 'name', l: '코드명(한글)', w: 'm' },
      { f: 'abbr', l: '영문 코드명', w: 'm', mono: true, up: true },
      { f: 'dom', l: '도메인', w: 's', mono: true, list: 'dl-cdom', ph: '코드C2' },
      { f: 'scope', l: '적용 범위', cb: true, w: 's', opts: () => CODE_SCOPES },
      { f: 'sys', l: '대상 시스템', cb: true, w: 's', dis: (r) => r.v.scope !== SYS, opts: () => sysOpts(c) },
      { f: 'ctype', l: '코드 타입', sel: true, w: 'xs', opts: () => CODE_TYPE_CHOICES.map((x) => [x, x] as const) },
      { f: 'vals', l: '값 수', calc: (r) => (filledCount(r.vals) ? `${filledCount(r.vals)}개` : ''), w: 'xs' },
      { f: 'desc', l: '설명', w: 'l' },
    ];
  return [
    { f: 'name', l: '엔터티명', w: 'm' },
    { f: 'abbr', l: '물리명', calc: (r) => entAbbr(r.v.name ?? '', bw, c.lk), w: 'm', mono: true },
    scopeCol(c),
    { f: 'desc', l: '설명', w: 'l' },
  ];
}

/** 고칠 행 칸(목업 EDIT_FIELDS — 적용 범위는 화면 · 바구니 값, 조정자 답 B) */
export const EDIT_FIELDS: Readonly<Record<GridKind, readonly string[]>> = {
  class: [],
  word: ['단어명', '영문약어명', '영문명', '형식단어', '적용 범위', '설명', '이음동의어', '금칙어'],
  term: ['용어명', '영문약어명', '도메인', '영문명', '적용 범위', '설명'],
  'entity-term': ['엔터티명', '영문약어명', '영문명', '적용 범위', '설명'],
  domain: ['도메인명', '물리 타입', '허용 값', '도메인그룹', '보안 속성', '적용 범위', '설명'],
  code: ['코드명', '영문명', '설명', '적용 범위', '대상 시스템', '코드값'],
};
/** 칸 이름 → 규칙 문제 칸(rules f) */
const EKEY: Readonly<Record<string, string>> = { 영문약어명: 'abbr', 영문명: 'eng', 형식단어: 'fmt', 이음동의어: 'syn', 금칙어: 'forbid', 도메인: 'dom', '물리 타입': 'dom', 도메인그룹: 'dg', 설명: 'desc', '허용 값': 'allow', '보안 속성': 'sec', '적용 범위': 'scope', '대상 시스템': 'sys', 코드값: 'vals' };
export function editColsOf(k: GridKind, c: ColCtx): GridCol[] {
  return EDIT_FIELDS[k].map((l, i) => {
    const col: GridCol = { f: l, l, w: l === '설명' ? 'l' : ['영문명', '이음동의어', '금칙어', '허용 값'].includes(l) || i === 0 ? 'm' : 's', mono: ['영문약어명', '물리 타입', '허용 값'].includes(l), key: i === 0 ? 'name' : (EKEY[l] ?? l) };
    if (l === '영문약어명') col.up = true;
    if (l === '형식단어') Object.assign(col, { sel: true, w: 'xs', opts: () => YN });
    if (l === '보안 속성') Object.assign(col, { sel: true, opts: () => SEC_OPTIONS.map((s) => [s, s] as const) });
    if (l === '적용 범위') Object.assign(col, { cb: true, opts: () => (k === 'code' ? CODE_SCOPES : c.lk.scopes.map(([a, b]) => [a, b] as const)) });
    if (l === '대상 시스템') Object.assign(col, { cb: true, opts: () => sysOpts(c), dis: (r: EditRow) => r.cur['적용 범위'] !== SYS });
    if (l === '코드값') Object.assign(col, { w: 'xs', calc: (r: GridRow) => `${filledCount(r.vals)}개` });
    if (l === '도메인') col.list = true;
    return col;
  });
}
/** 문제 칸 → 열 번호(목업 colOf) */
export const colOf = (cols: readonly GridCol[], f: string) => cols.findIndex((c) => (c.pf ?? [c.key ?? c.f]).includes(f) || f === `@${c.f}`);

/* ---------- 목록 칸(목업 resolveOpt · dispOf · firstMatch) ---------- */

const baseL = (l: string) => l.replace(/ \((작성 중|바구니)\)$/, '');
export const optsOf = (col: GridCol, r: GridRow | EditRow | null): Opt[] => col.opts?.(r) ?? [];
export function dispOf(col: GridCol, r: GridRow | EditRow | null, val: string): string {
  const o = optsOf(col, r).find((x) => x[0] === val);
  return o ? (o[0] === '' ? '' : baseL(o[1])) : val;
}
/** 값 · 이름 · 표시 글 → 값, '' → '', 그 밖 → null(고를 수 없음) */
export function resolveOpt(col: GridCol, r: GridRow | EditRow | null, text: string): string | null {
  const s = t(text).toLowerCase();
  if (!s) return '';
  const hit = optsOf(col, r)
    .filter((x) => x[0] !== '')
    .find((x) => x[0].toLowerCase() === s || x[1].toLowerCase() === s || baseL(x[1]).toLowerCase() === s);
  return hit ? hit[0] : null;
}
export function firstMatch(L: ReadonlyArray<readonly [string, string]>, text: string): readonly [string, string] | null {
  const s = t(text).toLowerCase();
  if (!s) return null;
  return L.find((x) => x[1].toLowerCase().startsWith(s)) ?? L.find((x) => x[1].toLowerCase().includes(s) || x[0].toLowerCase().includes(s)) ?? null;
}
export const datalistOf = (col: GridCol, r: GridRow | EditRow | null): Array<[string, string]> =>
  optsOf(col, r)
    .filter((o) => o[0] !== '')
    .map((o) => {
      const m = /\((작성 중|바구니)\)$/.exec(o[1]);
      return [baseL(o[1]), m ? `(${m[1]})` : ''];
    });

/* ---------- 용어 도메인 목록 · 추천 도메인(목업 domList · sugDom) ---------- */

/** [이름, 표시] — 사전 · 작성 중 · 바구니 */
export function domList(rows: Record<GridKind, GridRow[]>, lk: Lookup): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const seen = new Set<string>();
  const add = (d: string, h: string) => {
    if (!d || seen.has(d)) return;
    seen.add(d);
    out.push([d, h]);
  };
  lk.domains.filter((d) => !/^엔터티/.test(d)).forEach((d) => add(d, ''));
  rows.domain.map((r) => domName(r.v, lk.pol)).forEach((d) => add(d, '(작성 중)'));
  bkAdds(lk, 'domain').forEach((x) => add(x.name, '(바구니)'));
  return out;
}
const CODE_DOM = /^(코드|여부|구분)/;
/** 코드의 도메인 목록 — 코드 · 여부 · 구분 도메인만(목업 codeDomains). 고르기 도움일 뿐 전부가 아니다 */
export const codeDomList = (rows: Record<GridKind, GridRow[]>, lk: Lookup): Array<[string, string]> =>
  domList(rows, lk)
    .filter(([d]) => CODE_DOM.test(d))
    .sort((a, b) => a[0].localeCompare(b[0], 'ko', { numeric: true }));
/** 끝 단어의 분류 → 그 분류에서 용어가 가장 많이 쓰는 도메인(목업 sugDom — 쓰는 수가 같으면 목록 순서) */
export function sugDom(name: string, rows: Record<GridKind, GridRow[]>, lk: Lookup): string {
  const parts = decomp(name, batchWords(rows.word), lk);
  const last = parts[parts.length - 1];
  if (!last || last.unknown) return '';
  // 목업 257 — 사전에서 이은 분류, 없으면 이 표 · 바구니의 새 분류가 잇는 형식단어
  const c = lk.wordCls.get(last.w) || t(rows.class.find((r) => t(r.v.fw) === last.w)?.v.name) || bkAdds(lk, 'class').find((x) => x.vals?.fw === last.w)?.name;
  if (!c) return '';
  const L = domList(rows, lk)
    .map(([d]) => d)
    .filter((d) => parseDom(d)?.cls === c);
  return L.sort((a, b) => (lk.domUse.get(b) ?? 0) - (lk.domUse.get(a) ?? 0))[0] ?? '';
}

/* ---------- 행 → 바구니 행(목업 itemOf) ---------- */

const valsOf = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter((e): e is [string, string] => !!e[1]));
export function itemOf(k: GridKind, r: GridRow, c: ColCtx): BasketRow {
  const v = r.v;
  const key = r.bkey ?? newRowKey();
  const scope = v.scope || '공통';
  if (k === 'class') return { key, kind: 'class', op: 'add', name: t(v.name), vals: valsOf({ fw: t(v.fw), ...groupArg(c.lk, r), desc: t(v.desc) }), from: '직접 등록' };
  if (k === 'word') return { key, kind: 'word', op: 'add', name: t(v.name), abbr: UP(t(v.abbr)), vals: valsOf({ eng: t(v.eng), fmt: v.fmt || 'N', syn: split(v.syn).join(', '), forbid: split(v.forbid).join(', '), desc: t(v.desc), scope }), from: '직접 등록' };
  if (k === 'term') {
    const name = t(v.name);
    const parts = decomp(name, batchWords(c.rows.word), c.lk).filter((p) => !p.unknown).map((p) => p.w);
    const row: BasketRow = { key, kind: 'term', op: 'add', name, abbr: UP(t(v.abbr)), dom: t(v.dom) || r.dsug || '', vals: valsOf({ eng: t(v.eng), desc: t(v.desc), scope }), from: '직접 등록' };
    if (parts.length) row.parts = parts;
    return row;
  }
  if (k === 'entity-term') return { key, kind: 'entity-term', op: 'add', name: t(v.name), abbr: entAbbr(v.name ?? '', batchWords(c.rows.word), c.lk), dom: '엔터티 용어', vals: valsOf({ desc: t(v.desc), scope }), from: '직접 등록' };
  if (k === 'code') {
    // 적용 범위는 바구니 줄의 scope(시스템 코드 · 이름) — 신청 값 scope · targetSystem이 여기서 나온다(values.ts afterOf)
    const sys = v.scope === SYS ? t(v.sys) : '';
    const dom = t(v.dom);
    return { key, kind: 'code', op: 'add', name: t(v.name), abbr: UP(t(v.abbr)), ...(dom ? { dom } : {}), vals: valsOf({ ctype: v.ctype || DEF.code.ctype, desc: t(v.desc) }), codeVals: normVals(r.vals, r.valBase), ...(sys ? { scope: { code: sys, name: c.lk.scopes.find(([a]) => a === sys)?.[1] ?? sys } } : {}), from: '직접 등록' };
  }
  return { key, kind: 'domain', op: 'add', name: domName(v, c.lk.pol), abbr: '', dom: physOf(v), vals: valsOf({ ...groupOfRow(c.lk, r, c.rows.class), cls: t(v.cls), dataType: v.ty, len: t(v.len), scale: t(v.sc), allow: t(v.allow), sec: v.sec, desc: t(v.desc), scope }), from: '직접 등록' };
}

/* ---------- 화면 보정(목업 fixTerm · fixFmt · withSel) ---------- */

/** 용어 · 엔터티: 이 화면이 아는 단어로 미등록 · 약어 조합 · 형식단어 끝 · 약어 미입력을 다시 판정 */
export function fixTerm(k: GridKind, it: BasketRow, ps: readonly Prob[], c: ColCtx): Prob[] {
  const bw = batchWords(c.rows.word);
  const pol = c.lk.pol;
  const m = k === 'entity-term' ? entSuffix(it.name, pol) : null;
  const parts = decomp(m ? it.name.slice(0, -m.w.length) : it.name, bw, c.lk);
  const unk = parts.filter((p) => p.unknown);
  const fmtBatch = new Set(c.rows.word.filter((r) => t(r.v.name) && r.v.fmt === 'Y').map((r) => t(r.v.name)));
  const last = parts[parts.length - 1];
  let out = ps
    .filter((p) => !/^(미등록 단어|영문약어명은 단어 약어 조합)/.test(p.msg) && !(/^형식단어로 끝나지 않음/.test(p.msg) && last && fmtBatch.has(last.w)))
    // 문구는 화면 기준(굽은 따옴표 — 동작 목록 BH-dict-grid-027, 조정자 답 C)
    .map((p) => (p.f === 'dom' ? { ...p, msg: p.msg.replace(/^도메인 '(.+)'이 사전에 없음/, '도메인 ‘$1’이 사전에 없음') } : p));
  if (unk.length) out = [{ f: 'name', lvl: 'block', msg: `미등록 단어: ${unk.map((p) => p.w).join(', ')} — 단어 탭에 같이 작성하세요` }, ...out];
  else {
    const NL = pol.naming;
    const want = abbrOf(parts, NL.sep) + (m ? NL.sep + m.a : '');
    if (NL.composeLvl !== 'off' && it.abbr && it.abbr !== want) out.push({ f: 'abbr', lvl: NL.composeLvl, rule: 'naming.compose', msg: `영문약어명은 단어 약어 조합 ${want}여야 함` });
  }
  const noAbbr = parts.filter((p) => p.nw && !p.abbr).map((p) => p.w);
  if (noAbbr.length) out.push({ f: 'name', lvl: 'warn', msg: `작성 중인 단어의 영문약어명이 비어 있음: ${noAbbr.join(', ')}` });
  return out;
}
/** 형식단어 분류 연결은 분류 쪽에서(목업 fixFmt) */
export const fixFmt = (ps: readonly Prob[]): Prob[] =>
  ps.map((p) => (p.f === 'fmt' && /^형식단어 — 연결할/.test(p.msg) ? { f: 'fmt', lvl: 'warn' as const, msg: '형식단어 — 분류 연결은 도메인 그룹 · 분류 화면(또는 도메인분류 탭의 연결 형식단어)에서 합니다' } : p));
const noSys = (scope: string | undefined, sys: string | undefined): Prob[] => (scope === SYS && !t(sys) ? [{ f: 'sys', lvl: 'block', msg: '시스템 코드인데 대상 시스템이 없음' }] : []);
/** 코드값 목록의 막음(rules codeValueProblems) — 서버 결과와 같은 문구는 한 번만 */
function valsProbs(vals: readonly ValRow[] | undefined, base: readonly DictCodeValueIn[] | undefined, dom: string, ps: readonly Prob[], dict?: readonly CheckDictEntry[]): Prob[] {
  // 이미 사전에 있던 상위 값 관계는 서버가 판정한다 — 여기서는 값 · 이름 · 규격(길이 · 허용값)만
  return codeValueProblems(normVals(vals, base).map((x) => ({ v: x.value, nm: x.meaning })), dom ? specOfDom(dom, dict) : null)
    .filter((msg) => !ps.some((p) => p.f === 'vals' && p.msg === msg))
    .map((msg) => ({ f: 'vals', lvl: 'block', msg }));
}
/** 새 코드 행(목업 codeProbs) — 규칙 결과 + 도메인 · 대상 시스템. 코드값은 서버 판정이 오기 전(judged 아님)에만 화면에서 본다 — 서버가 통과시킨 값을 화면이 읽어 둔 규격으로 다시 막지 않는다(F-1216). dict = 사전 도메인의 규격 */
export function codeProbs(r: GridRow, ps: readonly Prob[], dict?: readonly CheckDictEntry[], judged = false): Prob[] {
  const dom = t(r.v.dom);
  const out = ps.filter((p) => p.f !== 'dom');
  // 사전에 있는지는 서버 판정만 믿는다 — 화면이 읽어 둔 목록은 앞부분뿐이라 뒤쪽 도메인을 없다고 하게 된다
  if (!dom) out.push({ f: 'dom', lvl: 'block', msg: '도메인이 비어 있음' });
  else if (!CODE_DOM.test(dom) || ps.some((p) => p.f === 'dom' && p.lvl === 'block')) out.push({ f: 'dom', lvl: 'block', msg: `도메인 ‘${dom}’이 사전에 없음 — 코드 · 여부 · 구분 도메인을 고르세요` });
  out.push(...noSys(r.v.scope, r.v.sys));
  if (!judged && !ps.some((p) => p.f === 'vals')) out.push(...valsProbs(r.vals, r.valBase, dom, ps, dict));
  return out;
}
/** 목록 칸에 목록에 없는 값 — 그 칸을 막음(입력 중인 칸은 떠날 때 판정, 목업 C1) */
export function withSel(cols: readonly GridCol[], r: GridRow | EditRow, edit: boolean, ps: readonly Prob[], focus: { rid: string; f: string } | null): Prob[] {
  const bad: Prob[] = [];
  for (const c of cols) {
    if (!(c.sel || c.cb) || c.rule) continue;
    if (c.dis?.(r as GridRow)) continue;
    const er = r as EditRow;
    const v = edit ? er.cur[c.f] : (r as GridRow).v[c.f];
    if (v == null || v === '') continue;
    if (edit && (er.cur[c.f] ?? '') === (er.orig[c.f] ?? '')) continue;
    if (focus && focus.rid === r.rid && focus.f === c.f) continue;
    if (!optsOf(c, r).some((o) => o[0] === v)) bad.push({ f: `@${c.f}`, lvl: 'block', msg: `선택할 수 없는 값 ‘${v}’ — 목록에서 고르세요` });
  }
  if (!bad.length) return [...ps];
  const ci = new Set(bad.map((p) => colOf(cols, p.f)));
  return [...bad, ...ps.filter((p) => !ci.has(colOf(cols, p.f)))];
}

/* ---------- 상태 · 집계(목업 stateOf · counts) ---------- */

export type RowState = 'empty' | 'none' | 'sent' | 'err' | 'warn' | 'ok';
export const nB = (ps: readonly Prob[]) => ps.filter((p) => p.lvl === 'block').length;
export const nW = (ps: readonly Prob[]) => ps.filter((p) => p.lvl !== 'block').length;
export function stateOf(r: GridRow | EditRow, k: GridKind, edit: boolean, ps: readonly Prob[]): RowState {
  if (edit) {
    if (r.sent) return 'sent';
    if (!changed(r as EditRow).length) return 'none';
  } else {
    if (isEmpty(k, r as GridRow)) return 'empty';
    if (r.sent) return 'sent';
  }
  return nB(ps) ? 'err' : nW(ps) ? 'warn' : 'ok';
}
export interface Counts {
  n: number;
  ok: number;
  warn: number;
  err: number;
  sent: number;
}
export function countOf(states: readonly RowState[]): Counts {
  const c: Counts = { n: 0, ok: 0, warn: 0, err: 0, sent: 0 };
  for (const s of states) {
    if (s === 'empty') continue;
    c.n++;
    if (s === 'ok' || s === 'warn' || s === 'err' || s === 'sent') c[s]++;
  }
  return c;
}

/* ---------- 붙여넣기 값(목업 setPasted) ---------- */

const TYMAP: Readonly<Record<string, string>> = { 가변문자: 'V', 고정문자: 'C', 숫자: 'N', 날짜: 'D', 일시: 'T', VARCHAR2: 'V', VARCHAR: 'V', CHAR: 'C', NUMBER: 'N', DATE: 'D', TIMESTAMP: 'T' };
/** 붙인 글 → 칸 값. bad = 목록 칸인데 맞는 값이 없음(글은 그대로 둔다) */
export function pastedValue(col: GridCol, r: GridRow | EditRow, raw: string, fallback: string): { v: string; bad: boolean } {
  let v = t(raw);
  let bad = false;
  if (col.sel || col.cb) {
    if (!v) v = fallback;
    else if (col.f === 'fmt' || col.f === '형식단어') v = /^(y|예|o|형식|true|1)$/i.test(v) ? 'Y' : /^(n|아니오|아니요|x|false|0)$/i.test(v) ? 'N' : v;
    else if (col.f === 'ty') {
      const u = v.toUpperCase();
      const ab = u.split(/\s/)[0]!;
      v = PHYS[ab] ? ab : (TYMAP[u] ?? TYMAP[v] ?? v);
    } else if (col.f === 'sec' || col.f === '보안 속성') v = col.f === 'sec' && v === '없음' ? '' : v;
    else {
      const o = resolveOpt(col, r, v);
      if (o !== null) v = o;
    }
    if (v && !optsOf(col, r).some((x) => x[0] === v)) bad = true;
  }
  if (col.up) v = UP(v);
  return { v, bad };
}

/* ---------- 고치기 행(목업 editRowOf · changed · chgOf · editProbs · cascHTML) ---------- */

const NAME_L: Readonly<Record<GridKind, string>> = { class: '분류명', word: '단어명', term: '용어명', 'entity-term': '엔터티명', domain: '도메인명', code: '코드명' };
export const isGridKind = (k: string): k is GridKind => GRID_KINDS.some(([x]) => x === k);
/**
 * 고칠 수 있는 항목(목업 editable 366) — 기관 · 승인된 판 · 진행 중 신청 없음 · 이 화면 종류. 검색 결과와 ?ids= 가 같이 쓴다.
 * 삭제 보관은 계약 상태(active · retired)에 없다 — 삭제가 적용된 항목은 사전 조회에 나오지 않는다.
 */
export const editable = (d: Pick<DictItemDetail, 'src' | 'ver' | 'kind' | 'pending'>) => d.src === 'org' && d.ver > 0 && !d.pending.length && isGridKind(d.kind);
/** 고칠 수 없는 사유(목업 addEditIds why) */
export function whyNot(d: Pick<DictItemDetail, 'src' | 'ver' | 'kind' | 'pending'> | null, commonRo: string): string {
  if (!d) return '없음';
  if (d.pending.length) return `${String(d.pending[0]!.docId ?? '')} 신청 중`.trim();
  if (d.kind === 'code' && d.src === 'common') return commonRo;
  if (d.src !== 'org') return '공통 표준';
  return d.ver <= 0 ? '승인 전' : '이 화면에서 고치지 않는 종류';
}
export function editRowOf(d: DictItemDetail): EditRow {
  const k = d.kind as GridKind;
  const have = Object.fromEntries(chgFields(d).map((f) => [f.l, f.cur]));
  const orig: Record<string, string> = {};
  for (const l of EDIT_FIELDS[k]) orig[l] = l === '적용 범위' ? '공통' : (have[l] ?? '');
  const valBase = d.code?.values ?? [];
  const vals = valRows(valBase);
  if (k === 'code') Object.assign(orig, { '적용 범위': orig['대상 시스템'] ? SYS : COMMON, 코드값: valsText(vals), [SORTS]: sortsOf(vals) });
  return {
    ...(k === 'code' ? { vals, valBase, spec: domTextOfItem(d) } : {}),
    rid: newRid(),
    id: d.id,
    k,
    oname: d.name,
    ver: d.ver,
    abbr: d.abbr,
    dom: d.relations.domain?.name ?? '',
    use: d.relations.terms.total,
    terms: k === 'word' ? d.relations.terms.items.map((x) => ({ name: x.name, abbr: x.abbr })) : [],
    orig,
    cur: { ...orig },
  };
}
/** 코드값의 순번(칸 이름이 아니라 견주기만 하는 값) — 줄 글에는 순번이 없어 따로 본다(BH-dict-grid-059) */
const SORTS = '코드값 순번';
const sortsOf = (vals: readonly ValRow[] | undefined) =>
  normVals(vals)
    .map((x) => `${x.value}:${x.sort}`)
    .sort()
    .join('\n');
/** 고칠 코드 행의 코드값을 넣는다 — 견주는 칸도 함께 */
export function setEditVals(r: EditRow, vals: ValRow[]): void {
  r.vals = vals;
  r.cur['코드값'] = valsText(vals);
  r.cur[SORTS] = sortsOf(vals);
}
export const changed = (r: EditRow) => EDIT_FIELDS[r.k].filter((l) => (r.cur[l] ?? '') !== (r.orig[l] ?? '') || (l === '코드값' && (r.cur[SORTS] ?? '') !== (r.orig[SORTS] ?? '')));
export function chgOf(r: EditRow): Record<string, FieldChange> {
  const c: Record<string, FieldChange> = {};
  for (const l of changed(r)) c[l] = [r.orig[l] ?? '', l === '영문약어명' ? UP(t(r.cur[l])) : t(r.cur[l])];
  if (r.k === 'code') {
    // 적용 범위 · 대상 시스템은 저장값 하나(‘공통’ 또는 시스템 코드 — change.ts 적용 범위 칸과 같은 값)
    delete c['적용 범위'];
    delete c['대상 시스템'];
    const [a, b] = [codeScopeOf(r.orig), codeScopeOf(r.cur)];
    if (a !== b) c['적용 범위'] = [a, b];
  }
  return c;
}
const codeScopeOf = (o: Record<string, string>) => (o['적용 범위'] === SYS ? t(o['대상 시스템']) : COMMON);
/** 고칠 행 → 바구니 변경 행 */
export const changeRowOf = (r: EditRow): BasketRow => ({ key: r.bkey ?? newRowKey(), kind: r.k, op: 'change', id: r.id, ver: r.ver, name: r.oname, ...(r.abbr ? { abbr: r.abbr } : {}), ...(r.dom ? { dom: r.dom } : {}), chg: chgOf(r), ...(r.k === 'code' && changed(r).includes('코드값') ? { codeVals: normVals(r.vals, r.valBase).sort((a, b) => a.sort - b.sort) } : {}) });
/** 서버 규칙 결과 → 바꾼 칸의 문제만(자기 이름 · 자기 동의어와의 겹침은 뺀다) + 이름 변경 경고 */
export function editProbs(r: EditRow, ps: readonly Prob[], dict?: readonly CheckDictEntry[], judged = false): Prob[] {
  const ch = changed(r);
  if (!ch.length) return [];
  const nameL = NAME_L[r.k];
  const fset = new Set(ch.map((l) => (l === nameL ? 'name' : (EKEY[l] ?? l))));
  if (ch.includes(nameL) && (r.k === 'term' || r.k === 'entity-term')) fset.add('abbr');
  if (fset.has('forbid')) fset.add('syn');
  if (fset.has('sys')) fset.add('scope');
  const had = new Set([...split(r.orig['이음동의어']), ...split(r.orig['금칙어'])]);
  const out = ps.filter((p) => {
    if (!fset.has(p.f)) return false;
    if (p.f === 'syn') {
      const m = /'([^']+)'/.exec(p.msg);
      if (m && had.has(m[1]!)) return false;
    }
    if (p.msg.includes(`(${r.id})`)) return false;
    if (p.f !== 'name' && (p.msg.includes(`'${r.oname}'`) || p.msg.includes(` ${r.oname} `))) return false;
    return true;
  });
  if (r.k === 'code') {
    out.push(...noSys(r.cur['적용 범위'], r.cur['대상 시스템']));
    // 원래 규격이 없던 코드 — 이 표에는 규격 칸이 없다(F-1184)
    if (ch.includes('코드값') && !(r.spec ?? r.dom)) out.push({ f: 'vals', lvl: 'block', msg: '도메인도 자체 규격도 없는 코드입니다 — 사전 화면의 변경 폼에서 도메인이나 자체 규격(타입 · 길이)을 먼저 정하세요' });
    if (!judged && ch.includes('코드값') && !out.some((p) => p.f === 'vals')) out.push(...valsProbs(r.vals, r.valBase, r.spec ?? r.dom, out, dict));
  }
  if (ch.includes(nameL) && t(r.cur[nameL])) out.push({ f: 'name', lvl: 'warn', msg: `과거 이름으로 남습니다 · 사용처 ${r.use}곳 재검토` });
  return out;
}
/** 단어 이름 · 약어를 바꾸면 그 단어를 쓰는 용어도 바뀐다(결정 Q1) — 바뀌는 용어 [이름 전후, 약어 전후] */
export function cascadeOf(r: EditRow, sep: string): Array<{ name: string; nm?: readonly [string, string]; ab?: readonly [string, string] }> {
  if (r.k !== 'word' || r.sent) return [];
  const ch = changed(r);
  if (!ch.includes('단어명') && !ch.includes('영문약어명')) return [];
  const c = chgOf(r);
  const out: Array<{ name: string; nm?: readonly [string, string]; ab?: readonly [string, string] }> = [];
  for (const x of r.terms) {
    const nn = c['단어명'] ? x.name.split(c['단어명'][0]).join(c['단어명'][1]) : x.name;
    const na = c['영문약어명']
      ? x.abbr
          .split(sep)
          .map((s) => (s === c['영문약어명']![0] ? c['영문약어명']![1] : s))
          .join(sep)
      : x.abbr;
    if (nn === x.name && na === x.abbr) continue;
    out.push({ name: x.name, ...(nn !== x.name ? { nm: [x.name, nn] as const } : {}), ...(na !== x.abbr ? { ab: [x.abbr, na] as const } : {}) });
  }
  return out;
}
/** 바구니 변경 행의 바뀐 값을 고칠 행에 얹는다(바구니 표 — 목업 loadBasket). codeVals = 코드 변경 행의 새 코드값 */
export function withChanges(r: EditRow, chg: Record<string, FieldChange> | undefined, codeVals?: BasketRow['codeVals']): EditRow {
  const cur = { ...r.cur };
  for (const [l, pr] of Object.entries(chg ?? {})) cur[l] = String(pr[1] ?? '');
  if (r.k !== 'code') return { ...r, cur };
  // 신청 값 하나(‘공통’ 또는 시스템 코드)를 표의 두 칸으로
  const sc = chg?.['대상 시스템'] ?? chg?.['적용 범위'];
  if (sc) {
    const sys = sc[1] === COMMON ? '' : sc[1];
    Object.assign(cur, { '적용 범위': sys ? SYS : COMMON, '대상 시스템': sys });
  }
  if (!codeVals) return { ...r, cur };
  // 바구니의 값이 사전 값보다 새것이다 — 상위 값 · 유효기간도 바구니 쪽을 먼저 지킨다
  const out: EditRow = { ...r, cur, valBase: mergeVals(r.valBase ?? [], codeVals) };
  setEditVals(out, valRows(codeVals));
  return out;
}
const fullVal = (x: NonNullable<BasketRow['codeVals']>[number]): DictCodeValueIn => ({ parentValue: null, status: 'active', ...x });

/* ---------- 바구니 표(목업 rowFromItem · loadBasket · reflect) ---------- */

export function rowFromItem(x: BasketRow): GridRow | null {
  if (x.op !== 'add' || !isGridKind(x.kind)) return null;
  const k = x.kind;
  const vv = x.vals ?? {};
  // 도메인 없이 자체 규격인 코드는 이 표에 칸이 없다 — 바구니에 그대로 둔다(사전 화면 폼에서 고친다)
  if (k === 'code' && vv.ownType) return null;
  const v: Record<string, string> = { ...DEF[k], name: x.name ?? '', desc: vv.desc ?? '' };
  if (vv.scope) v.scope = vv.scope;
  if (k === 'class') Object.assign(v, { group: vv.gid ?? '', fw: vv.fw ?? '' });
  if (k === 'word') Object.assign(v, { abbr: x.abbr ?? '', eng: vv.eng ?? '', fmt: vv.fmt === 'Y' ? 'Y' : 'N', syn: vv.syn ?? '', forbid: vv.forbid ?? '' });
  if (k === 'term') Object.assign(v, { abbr: x.abbr ?? '', dom: x.dom ?? '', eng: vv.eng ?? '' });
  if (k === 'domain') {
    const m = parseDom(x.name);
    Object.assign(v, m ? { cls: m.cls, ty: m.ab, len: m.len, sc: m.sc } : { cls: vv.cls ?? '', ty: vv.dataType ?? '', len: vv.len ?? '', sc: vv.scale ?? '' }, { allow: vv.allow ?? '', sec: vv.sec ?? '' });
    if (!m && !vv.cls && x.name && !vv.dataType) v.cls = x.name;
    delete v.name;
  }
  if (k === 'code') Object.assign(v, { abbr: x.abbr ?? '', dom: x.dom ?? '', scope: x.scope ? SYS : COMMON, sys: x.scope?.code ?? '', ctype: vv.ctype || DEF.code.ctype! });
  const r: GridRow = { rid: newRid(), bkey: x.key, v };
  if (k === 'code') Object.assign(r, { vals: valRows(x.codeVals ?? []), valBase: (x.codeVals ?? []).map(fullVal) });
  if (k === 'domain' && vv.gid && v.cls) r.dg = { cls: v.cls, group: vv.group ?? '', gid: vv.gid };
  if (k === 'term' || k === 'entity-term') r.an = v.name;
  // 바구니에 적힌 용어 약어: 미정으로 시작한다 — 불러온 이름의 단어 조회가 끝나면 따라갈지 잠글지 값으로 판별한다(ldStep — R1-10 · R2-10 · R3-01). 손대지 않으면 값은 그대로(TPG6F04-03)
  return k === 'term' ? relock(r) : r;
}
/** 쓸 수 있는 바구니 표 저장본 — 행 서명이 있어야 한다(서명 없는 옛 저장본은 바구니에서 새로 읽는다 — R1-03) */
export const usableBk = (bk: Pick<BkSet, 'base'> | null | undefined): boolean => !!bk && !!bk.base;
/** 손대지 않은 바구니 행 — 불러올 때 서명과 같다. 서명을 모르면 고친 행으로 보지 않는다(바구니의 지금 값 유지) */
export function untouched(B: Pick<BkSet, 'base'>, r: GridRow | EditRow): boolean {
  if (!r.bkey) return false;
  const sg = B.base?.[r.bkey];
  return sg === undefined || sg === rowSig(r);
}

/* ---------- 서버 검사 요청 상한(apps/api dict-check.input.ts — 한 번에 500건 · 칸 길이) ---------- */

export const CHECK_MAX = 500;
const STR_MAX: Readonly<Record<string, number>> = { name: 200, abbr: 200, eng: 200, desc: 4000, dom: 100, cls: 100, scope: 64, dg: 100, fw: 100, group: 64, sys: 64 };
const LIST_MAX: Readonly<Record<string, readonly [number, number]>> = { syn: [50, 100], forbid: [50, 100] };
/** 형식 상한을 넘는 칸 — 이런 항목은 서버에 보내지 않고(묶음 전체가 거부된다) 그 행만 화면에서 막는다(R1-09) */
export function overLimit(it: Readonly<Record<string, unknown>>): Prob[] {
  const out: Prob[] = [];
  for (const [f, max] of Object.entries(STR_MAX)) {
    const x = it[f];
    if (typeof x === 'string' && x.length > max) out.push({ f, lvl: 'block', msg: `${max}자까지 쓸 수 있습니다 — 지금 ${x.length}자` });
  }
  for (const [f, [n, max]] of Object.entries(LIST_MAX)) {
    const x = it[f];
    if (!Array.isArray(x)) continue;
    if (x.length > n) out.push({ f, lvl: 'block', msg: `${n}개까지 쓸 수 있습니다 — 지금 ${x.length}개` });
    else if (x.some((e) => String(e).length > max)) out.push({ f, lvl: 'block', msg: `한 개에 ${max}자까지 쓸 수 있습니다` });
  }
  const vs = Array.isArray(it.vals) ? (it.vals as Array<{ v: string; nm: string }>) : [];
  if (vs.length > 1000) out.push({ f: 'vals', lvl: 'block', msg: `코드값은 1,000개까지 쓸 수 있습니다 — 지금 ${vs.length.toLocaleString('en-US')}개` });
  else if (vs.some((x) => x.v.length > 100 || x.nm.length > 200)) out.push({ f: 'vals', lvl: 'block', msg: '코드값은 100자, 이름은 200자까지 쓸 수 있습니다' });
  return out;
}
/** 상한 건수로 나누기 */
export function chunks<T>(L: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < L.length; i += n) out.push(L.slice(i, i + n));
  return out;
}

/** 행 값 서명 — 신규 행은 칸 값, 고칠 행은 지금 값 */
export const rowSig = (r: GridRow | EditRow): string => JSON.stringify('cur' in r ? r.cur : r.vals ? { ...r.v, vals: normVals(r.vals) } : r.v);
/** 바구니 → 표(추가 행 = 신규 표, 변경 행 = 고칠 행 — 상세는 부르는 쪽이 읽어 details로 준다) */
export function bkSetOf(items: readonly BasketRow[], at: string, view: 'new' | 'edit' | undefined, details: ReadonlyMap<string, DictItemDetail>): BkSet {
  const base: Record<string, string> = {};
  const B: BkSet = { rows: emptyRows(), edit: [], keys: [], at, view: view ?? 'new', skip: 0, base };
  for (const x of items) {
    if (x.op === 'add') {
      const r = rowFromItem(x);
      if (r) {
        B.rows[x.kind as GridKind].push(r);
        B.keys.push(x.key);
        base[x.key] = rowSig(r);
        continue;
      }
    }
    if (x.op === 'change' && x.id) {
      const d = details.get(x.id);
      if (d && editable(d) && Object.keys(x.chg ?? {}).every((l) => EDIT_FIELDS[d.kind as GridKind].includes(l))) {
        const er: EditRow = { ...withChanges(editRowOf(d), x.chg, x.codeVals), bkey: x.key };
        B.edit.push(er);
        B.keys.push(x.key);
        base[x.key] = rowSig(er);
        continue;
      }
    }
    B.skip++;
  }
  if (!GRID_KINDS.some(([k]) => B.rows[k].length) && B.edit.length) B.view = 'edit';
  return B;
}
export type Built = BasketRow | 'keep' | null;
/**
 * [바구니에 반영](목업 reflect) — 표에 보인 원래 행 키로: 지운 · 비운 · 바뀐 칸이 없어진 행은 바구니에서 빼고, 오류 행은 원래 내용을 두고,
 * 고친 행은 바꾸고, 표에 새로 쓴 행은 더한다(같은 항목이 이미 있으면 건너뜀). 표에 보이지 않은 바구니 행은 그대로.
 * cur = 반영하는 순간의 바구니(다른 곳에서 그사이 빠진 키는 되살리지 않는다).
 */
export function reflectBasket(cur: readonly BasketRow[], keys: readonly string[], built: ReadonlyMap<string, Built>, adds: readonly BasketRow[]): { items: BasketRow[]; upd: number; rm: number; add: number; dup: number } {
  let upd = 0;
  let rm = 0;
  let add = 0;
  let dup = 0;
  const items = cur.flatMap((x) => {
    if (!keys.includes(x.key)) return [x];
    const v = built.get(x.key);
    if (v == null) {
      rm++;
      return [];
    }
    if (v === 'keep') return [x];
    const o = { ...x, ...v, key: x.key };
    if (JSON.stringify(o) !== JSON.stringify(x)) upd++;
    return [o];
  });
  for (const it of orderRows(adds)) {
    if (items.some((x) => (it.id && x.id === it.id) || (!it.id && !x.id && x.kind === it.kind && x.name === it.name))) {
      dup++;
      continue;
    }
    items.push(it);
    add++;
  }
  return { items, upd, rm, add, dup };
}
