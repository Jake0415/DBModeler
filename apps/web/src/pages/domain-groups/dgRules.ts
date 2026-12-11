/**
 * 도메인 그룹 · 분류 화면 규칙(SC-17) — 순수. 목업 domain-groups.html model · draw · classState · cfItem.
 * 막는 이유 · 검사 문구는 @neodb/rules(domainGroupBlocks · domainGroupFormProblems · classProblems · checkItem)의 결과를 그대로 쓴다.
 */
import { DOMAIN_GROUP_ACT_NAME, type ApiError, type CheckProblem } from '@neodb/domain';
import { chosungOf, classProblems, domainGroupBlocks, domainGroupFormProblems, type ClassCtx, type DomainGroupBlocks } from '@neodb/rules';
import { failureText } from '../../session/failure';
import { newRowKey, OP_LABEL, type BasketRow, type FieldChange } from '../dictionary/request/basket';
import { rulesCheckPort, type CheckCtx } from '../dictionary/request/check';
import { nowStr } from '../dictionary/request/drafts';
import type { DomainClass, DomainGroup, DomainGroupList, DomainGroupLogRow } from './dgPort';

export const NOT_DA = '도메인 그룹 직접 관리 권한(DA)이 필요합니다';
export const NO_REQ = '사전 신청 권한이 없습니다';
export const COMMON_RO = '공통(행안부) 표준은 조회 전용입니다';
export const COMMON_CLS = '공통표준 원문 — 공통표준 관리에서 새 판 신청';
export const STALE_TEXT = '저장하지 않았습니다. 그사이 다른 사람이 이 그룹을 바꿨습니다. 새 내용을 확인한 뒤 다시 저장하세요';

export const SRC_LABEL = { common: '공통', org: '기관' } as const;
export const ST_LABEL = { active: '유효', retired: '사용 중지' } as const;

/* ---------- 목록 ---------- */

/** 새 분류(내 바구니 · 진행 중 신청) */
export interface Pend {
  key: string;
  src: 'basket' | 'open';
  doc: string | null;
  name: string;
  fw: string;
  groupId: string;
  desc: string;
}
export interface DgView {
  items: readonly DomainGroup[];
  pend: readonly Pend[];
  /** 분류 id → 바구니에 담긴 변경 · 사용 중지 행 */
  inBk: ReadonlyMap<string, BasketRow>;
}
/** 서버 목록 + 내 바구니의 분류 행 */
export function viewOf(list: DomainGroupList, basket: readonly BasketRow[]): DgView {
  const mine = basket.filter((r) => r.kind === 'class');
  const pend: Pend[] = [
    ...mine.filter((r) => r.op === 'add').map((r): Pend => ({ key: `b:${r.key}`, src: 'basket', doc: null, name: r.name, fw: r.vals?.fw ?? '', groupId: r.vals?.gid ?? '', desc: r.vals?.desc ?? '' })),
    ...list.pending.map((p): Pend => ({ key: `o:${p.doc ?? ''}:${p.groupId}:${p.name}`, src: 'open', doc: p.doc, name: p.name, fw: p.fw, groupId: p.groupId, desc: p.description })),
  ];
  return { items: list.items, pend, inBk: new Map(mine.flatMap((r) => (r.op !== 'add' && r.id ? [[r.id, r] as const] : []))) };
}
export const pendOf = (v: DgView, gid: string): Pend[] => v.pend.filter((p) => p.groupId === gid);
export const marked = (v: DgView, c: DomainClass): boolean => !!c.request || v.inBk.has(c.id);

/** 목업 listMatch의 name 갈래 — 여러 단어는 모두, 초성 · 띄어쓰기 무시, 한두 글자는 앞 두 칸의 앞부분 */
const norm = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .toLowerCase()
    .trim();
export function nameMatch(q: string, fields: readonly string[]): boolean {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const fs = fields.map(norm);
  const one = (w: string): boolean => {
    if (/^[ㄱ-ㅎ]+$/.test(w)) return fs.some((f) => chosungOf(f).includes(w));
    if (words.length === 1 && w.length <= 2) return fs.slice(0, 2).some((f) => f.startsWith(w));
    return fs.some((f) => f.includes(w) || f.replace(/\s+/g, '').includes(w));
  };
  return (words.length > 1 && one(words.join(''))) || words.every(one);
}

export type SrcF = '' | '공통' | '기관';
export type StF = '' | '사용' | '미사용' | '신청';
export interface Cond {
  q: string;
  src: SrcF;
  st: StF;
}
export const SRC_CHIPS: ReadonlyArray<readonly [SrcF, string]> = [['', '전체'], ['공통', '공통'], ['기관', '기관']];
export const ST_CHIPS: ReadonlyArray<readonly [StF, string]> = [['', '전체 상태'], ['사용', '유효'], ['미사용', '사용 중지'], ['신청', '신청 중 · 바구니']];
/** 걸린 조건 칩 — [칸, 글] */
export const condChips = (c: Cond): Array<[keyof Cond, string]> => {
  const out: Array<[keyof Cond, string]> = [];
  if (c.q) out.push(['q', `검색: ${c.q}`]);
  if (c.src) out.push(['src', `출처: ${c.src}`]);
  if (c.st) out.push(['st', `상태: ${ST_CHIPS.find(([k]) => k === c.st)![1]}`]);
  return out;
};

export interface TreeRow {
  g: DomainGroup;
  cs: DomainClass[];
  ps: Pend[];
  open: boolean;
  /** 펼칠 것이 있나 */
  has: boolean;
}
export function treeOf(v: DgView, c: Cond, opened: ReadonlySet<string>): { rows: TreeRow[]; orphan: Pend[]; nG: number; nC: number } {
  const srcOk = (s: 'common' | 'org') => !c.src || SRC_LABEL[s] === c.src;
  const stOk = (s: 'active' | 'retired') => !c.st || c.st === (s === 'active' ? '사용' : '미사용');
  const pendOk = (p: Pend, hit: boolean) => srcOk('org') && (!c.st || c.st === '신청') && (hit || nameMatch(c.q, [p.name, p.fw]));
  const rows = v.items.flatMap((g): TreeRow[] => {
    const hit = nameMatch(c.q, [g.name, g.description]);
    const pend = pendOf(v, g.id);
    const cs = g.classes.filter((x) => srcOk(x.src) && (c.st === '신청' ? marked(v, x) : stOk(x.status)) && (hit || nameMatch(c.q, [x.name, x.fw, x.description])));
    const ps = pend.filter((p) => pendOk(p, hit));
    if (!(srcOk(g.src) && stOk(g.status) && hit) && !cs.length && !ps.length) return [];
    return [{ g, cs, ps, open: opened.has(g.id) || !!c.q || c.st === '신청', has: g.classes.length + pend.length > 0 }];
  });
  const known = new Set(v.items.map((g) => g.id));
  return { rows, orphan: v.pend.filter((p) => !known.has(p.groupId) && pendOk(p, false)), nG: rows.length, nC: rows.reduce((n, r) => n + r.cs.length, 0) };
}
export const classCount = (v: DgView): number => v.items.reduce((n, g) => n + g.classes.length, 0);
/** 조건이 없을 때의 결과 줄 */
export function summary(v: DgView): string {
  const k = v.items.flatMap((g) => g.classes).filter((c) => marked(v, c)).length;
  return `그룹 ${v.items.length}개 · 분류 ${classCount(v)}개${v.pend.length ? ` · 신청 중 · 바구니 분류 ${v.pend.length}개` : ''}${k ? ` · 변경 · 사용 중지 신청 중 · 바구니 ${k}개` : ''}`;
}

/* ---------- 주소 ---------- */

export function readUrl(search: string): Cond & { sel: string | null } {
  const p = new URLSearchParams(search);
  const src = p.get('src') as SrcF | null;
  const st = p.get('st') as StF | null;
  return { q: p.get('q') ?? '', src: SRC_CHIPS.some(([k]) => k === src) ? src! : '', st: ST_CHIPS.some(([k]) => k === st) ? st! : '', sel: p.get('sel') || null };
}
/** 이 화면의 칸(q · src · st · sel)만 바꾼 주소 */
export function writeUrl(search: string, c: Cond, sel: string | null): string {
  const p = new URLSearchParams(search);
  for (const [k, v] of [['q', c.q.trim()], ['src', c.src], ['st', c.st], ['sel', sel ?? '']] as const) {
    p.delete(k);
    if (v) p.set(k, v);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

/* ---------- 막는 이유 ---------- */

/** 그룹 — 서버 blocks에 내 바구니의 새 분류까지 더해 다시 본다 */
export const groupBlocks = (v: DgView, g: DomainGroup): DomainGroupBlocks =>
  domainGroupBlocks({ src: g.src, status: g.status, classes: g.classes, domains: g.domainCount, pending: pendOf(v, g.id).map((p) => p.name) });

/** 도메인 이름들 — 상세가 앞 일부만 주어도 길이는 전체 수(문구의 n) */
const padDoms = (c: DomainClass, names: readonly string[]): string[] => Array.from({ length: Math.max(c.domainCount, names.length) }, (_, i) => names[i] ?? '');
const classCtx = (v: DgView, fws: readonly string[], pending: readonly string[], doms: readonly string[]): ClassCtx => ({
  classes: v.items.flatMap((g) => g.classes).map((c) => ({ id: c.id, src: c.src, name: c.name, fw: c.fw, group: c.groupId, status: c.status, desc: c.description })),
  groups: v.items.map((g) => ({ id: g.id, active: g.status === 'active' })),
  formatWords: fws,
  pending,
  domainsOf: () => doms,
});

export interface ClassState {
  /** 변경 · 사용 중지를 못 담는 이유(빈 글자 = 담을 수 있음) */
  chg: string;
  unuse: string;
  /** 분류명을 못 바꾸는 이유 */
  nameLock: string;
}
/** names = 이 분류의 도메인 이름(상세) */
export function classState(c: DomainClass, v: DgView, names: readonly string[]): ClassState {
  const doms = padDoms(c, names);
  const bk = v.inBk.get(c.id);
  const rule = classProblems({ op: 'retire', id: c.id, why: '-' }, classCtx(v, [], [], doms))[0]?.msg ?? '';
  const fixed = c.src === 'common' || c.status !== 'active' ? rule : '';
  const base = fixed || (c.request ? `${c.request.doc ?? '다른 신청'}에서 이 분류를 신청 중(${OP_LABEL[c.request.op]}) — 결재가 끝난 뒤 다시 담으세요` : '');
  return {
    chg: base || (bk?.op === 'retire' ? '바구니에 사용 중지로 담겨 있습니다 — 바구니에서 빼야 변경을 담을 수 있습니다' : ''),
    unuse: base || rule || (bk ? (bk.op === 'retire' ? '이미 바구니에 사용 중지로 담겨 있습니다' : '바구니에 변경으로 담겨 있습니다 — 바구니에서 빼야 사용 중지를 담을 수 있습니다') : ''),
    nameLock: doms.length ? `도메인 ${doms.length}개(${doms.slice(0, 4).join(', ')}${doms.length > 4 ? ' 외' : ''})의 이름이 분류명으로 시작해 분류명은 바꿀 수 없습니다(연결 형식단어 · 도메인 그룹 · 설명만)` : '',
  };
}

/* ---------- 분류 신청 ---------- */

export interface ClassValues {
  name: string;
  fw: string;
  groupId: string;
  desc: string;
}
export interface FormCtx {
  view: DgView;
  /** 사전 형식단어 */
  fws: readonly string[];
  basket: readonly BasketRow[];
  /** 고치는 분류의 도메인 이름 */
  doms: readonly string[];
}
const LABEL = { name: '분류명', fw: '연결 형식단어', groupId: '도메인그룹', desc: '설명' } as const;
export type Field = keyof typeof LABEL;

/** 지금 값 — 바구니에 담은 변경(row)이 있으면 그 값 */
export function valuesOf(c: DomainClass, row?: BasketRow): ClassValues {
  const x = row?.op === 'change' ? row.chg : undefined;
  return { name: x?.[LABEL.name]?.[1] ?? c.name, fw: x?.[LABEL.fw]?.[1] ?? c.fw, groupId: (x?.[LABEL.groupId] && row?.vals?.gid) || c.groupId, desc: x?.[LABEL.desc]?.[1] ?? c.description };
}
export function changedFields(c: DomainClass, v: ClassValues): Field[] {
  const o = valuesOf(c);
  return (Object.keys(LABEL) as Field[]).filter((f) => v[f].trim() !== o[f].trim());
}
export const changedLabels = (c: DomainClass, v: ClassValues): string[] => changedFields(c, v).map((f) => LABEL[f]);
/** 폼을 연 때의 분류(base)에서 내가 바꾼 칸만 지금 분류(c) 위에 얹은 값 */
export function rebase(base: DomainClass, v: ClassValues, c: DomainClass): ClassValues {
  const out = valuesOf(c);
  for (const f of changedFields(base, v)) out[f] = v[f];
  return out;
}
/** 두 판의 분류 — 달라진 칸 [이름, 앞, 뒤] */
export const movedRows = (a: DomainClass, b: DomainClass, gName: (id: string) => string): Array<readonly [string, string, string]> => {
  const [x, y] = [valuesOf(a), valuesOf(b)];
  return changedFields(a, y).map((f) => (f === 'groupId' ? ([LABEL[f], gName(x[f]), gName(y[f])] as const) : ([LABEL[f], x[f], y[f]] as const)));
};
/** 변경 행 — 바뀐 칸만. 그룹은 이름으로 보이고 id는 vals.gid(사전 도메인 행과 같은 방식) */
export function changeRow(c: DomainClass, v: ClassValues, view: DgView): BasketRow {
  const nameOf = (id: string) => view.items.find((g) => g.id === id)?.name ?? id;
  const o = valuesOf(c);
  const fs = changedFields(c, v);
  const chg: Record<string, FieldChange> = {};
  for (const f of fs) chg[LABEL[f]] = f === 'groupId' ? [nameOf(o.groupId), nameOf(v.groupId)] : [o[f], v[f].trim()];
  return { key: newRowKey(), kind: 'class', op: 'change', id: c.id, ver: c.ver, name: c.name, chg, ...(fs.includes('groupId') ? { vals: { gid: v.groupId } } : {}) };
}
export const retireRow = (c: DomainClass, why: string): BasketRow => ({ key: newRowKey(), kind: 'class', op: 'retire', id: c.id, ver: c.ver, name: c.name, why: why.trim() });
export function addRow(v: ClassValues, view: DgView): BasketRow {
  return { key: newRowKey(), kind: 'class', op: 'add', name: v.name.trim(), vals: { fw: v.fw, gid: v.groupId, group: view.items.find((g) => g.id === v.groupId)?.name ?? '', desc: v.desc.trim() } };
}

/** 바구니에 담은 새 형식단어(형식단어 Y) */
const bkWords = (basket: readonly BasketRow[]) => basket.filter((r) => r.kind === 'word' && r.op === 'add' && r.vals?.fmt === 'Y').map((r) => r.name);
const allWords = (x: FormCtx, self?: DomainClass): string[] => [...new Set([...x.fws, ...bkWords(x.basket), ...(self?.fw ? [self.fw] : [])])];
/** 이 단어가 연결된 사용 중 분류 */
export const classOfFw = (v: DgView, w: string): DomainClass | undefined => v.items.flatMap((g) => g.classes).find((c) => c.status === 'active' && c.fw === w);
export function fwOptions(x: FormCtx, self?: DomainClass): Array<{ w: string; label: string }> {
  const bk = bkWords(x.basket);
  return allWords(x, self).map((w) => {
    const k = classOfFw(x.view, w);
    const at = k ? (k.id === self?.id ? '이 분류(현재)' : `분류 ‘${k.name}’에 연결됨`) : bk.includes(w) && !x.fws.includes(w) ? '바구니의 새 단어' : '연결 안 됨';
    return { w, label: `${w} — ${at}` };
  });
}
export const freeWords = (x: FormCtx, self?: DomainClass): string[] => allWords(x, self).filter((w) => !classOfFw(x.view, w));
/** 도움말의 단어 나열 — 공통표준 형식단어가 수백 개라 앞 20개까지만 */
export const wordList = (ws: readonly string[]): string => ws.slice(0, 20).join(', ') + (ws.length > 20 ? ` 외 ${ws.length - 20}개` : '');

/** 신청 중이거나 바구니에 담긴 새 분류 이름 */
const pendingNames = (x: FormCtx) => [...x.view.pend.map((p) => p.name), ...x.basket.filter((r) => r.kind === 'class' && r.op === 'add').map((r) => r.name)];
const ctxOf = (x: FormCtx, self?: DomainClass) => classCtx(x.view, allWords(x, self), pendingNames(x), x.doms);

export function changeProblems(c: DomainClass, v: ClassValues, x: FormCtx, inBk: boolean): CheckProblem[] {
  const ps = classProblems({ op: 'change', id: c.id, name: v.name, fw: v.fw, group: v.groupId, desc: v.desc }, ctxOf(x, c));
  // 바구니에 변경이 있으면 빼는 방법을 덧붙인다(BH-047)
  return inBk && !changedFields(c, v).length && ps[0] ? [{ ...ps[0], msg: `${ps[0].msg} — 담긴 변경을 빼려면 바구니에서 지우세요` }] : ps;
}
export const retireProblems = (c: DomainClass, x: FormCtx): CheckProblem[] => classProblems({ op: 'retire', id: c.id, why: '-' }, { ...ctxOf(x, c), domainsOf: () => padDoms(c, x.doms) });

/** 추가 — 사전 화면과 같은 항목 검사(checkItem, 문맥이 있을 때) + 분류 판정(연결 주의 · 목록만 아는 겹침) */
export function addProblems(v: ClassValues, x: FormCtx, dict: CheckCtx | null): CheckProblem[] {
  const own = classProblems({ op: 'add', name: v.name, fw: v.fw, group: v.groupId, desc: v.desc }, ctxOf(x));
  if (!dict) return own;
  const all = x.view.items.flatMap((g) => g.classes);
  const item = rulesCheckPort({
    ...dict,
    classes: all.map((c) => ({ name: c.name, group: c.groupId, fw: c.fw, active: c.status === 'active' })),
    groups: x.view.items.map((g) => ({ id: g.id, name: g.name, active: g.status === 'active' })),
  }).check(addRow(v, x.view), x.basket);
  return [...item, ...own.filter((p) => p.lvl === 'warn' || !item.some((i) => i.lvl === 'block' && i.f === p.f))];
}
export const firstBlock = (ps: readonly CheckProblem[]): string => ps.find((p) => p.lvl === 'block')?.msg ?? '';

/* ---------- 그룹 저장 ---------- */

export const groupFormProblems = (x: { name: string; desc: string }, groups: readonly DomainGroup[], self?: string): string[] => domainGroupFormProblems({ name: x.name, description: x.desc }, groups, self);

/** 실패 해석 — reload = 다시 읽기, close = 창을 닫음 */
export function groupFailure(status: number, e: ApiError): { text: string; reload: boolean; close: boolean } {
  const reason = (e.detail as { reason?: unknown } | undefined)?.reason;
  if (status === 403) return { text: e.code === 'FORBIDDEN' ? NOT_DA : e.message, reload: false, close: false };
  if (status === 404) return { text: e.message, reload: true, close: true };
  if (status === 409 && e.code === 'CONFLICT_STALE_REVISION') return { text: STALE_TEXT, reload: true, close: false };
  if (status === 409 && e.code === 'CONFLICT_STATE') {
    if (reason === 'name_locked') return { text: '사용 중인 그룹은 이름을 바꿀 수 없습니다', reload: true, close: false };
    return { text: reason === 'common' ? COMMON_RO : e.message, reload: true, close: true };
  }
  if (status === 409) return { text: e.message, reload: true, close: false };
  if (status >= 400 && status < 500) return { text: e.message, reload: false, close: false };
  return { text: failureText('저장', e), reload: false, close: false };
}

/** 변경 기록의 동작 글 — 그룹 수정(이름 가 → 나 · 설명) */
export function logAct(e: Pick<DomainGroupLogRow, 'act' | 'detail'>): string {
  const parts = Object.entries(e.detail).map(([k, d]) => (k === 'name' ? `이름 ${d[0]} → ${d[1]}` : '설명'));
  return DOMAIN_GROUP_ACT_NAME[e.act] + (e.act === 'edit' && parts.length ? `(${parts.join(' · ')})` : '');
}
/** 시각 — 이 브라우저 시간대. 날짜가 아니면 그대로 */
export function atText(at: string): string {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? at : nowStr(d);
}
