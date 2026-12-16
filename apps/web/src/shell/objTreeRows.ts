/**
 * 모델 트리 객체 행 · 메뉴(순수 — T-P2-G6F09). 목업 app.js drawTree 3030 ~ 3100 · menuOf 3300 ~ 3345.
 * - 묶음 차례: 다이어그램 보기 · 엔터티 · 관계(물리: 관계 (FK) · 제약조건) · 지운 항목 · 표준 용어 · 도메인(용어 · 도메인).
 * - 메뉴: 역할 없음 = 숨김(editWhy 'hidden'), 지금 못 함 = 흐리게 + 이유(R-17). 보기에서 빼기 · 위로 · 아래로 · PK는 목업과 같은 이유.
 */
import { isDocStdStatus, type AttrSnap, type EntitySnap } from '@neodb/model-doc';
import type { Area, Me } from '@neodb/api-client';
import { SUBTYPE_KIND_NAME } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { accessFor, meToActor, rulesCtxFor } from '../session/access';
import { areaInfoAccess, josa } from '../pages/system/areaRules';
import type { TreeData, TreeRel } from './treeCmdBus';

export type FolderId = 'vgrp' | 'egrp' | 'fgrp' | 'rgrp' | 'bgrp' | 'prgrp' | 'cgrp' | 'igrp' | 'xgrp' | 'sgrp' | 'tgrp' | 'dgrp';
/** 서브타입 묶음 행(BH-_shell-089 — 목업 app.js 3125: 슈퍼타입 이름 + ‘<종류> · <하위 수>’, 툴팁 = 하위 이름) */
export interface SubRowInfo {
  kind: string;
  n: number;
  kids: string;
}
export type Row =
  | { key: FolderId; kind: 'folder'; label: string; count: string | null; lv: number; warn?: boolean }
  | { key: string; kind: 'area'; area: Area; lv: number }
  | { key: string; kind: 'view'; view: string; label: string; count: number; lv: number }
  | { key: string; kind: 'entity'; e: EntitySnap; lv: number; open: boolean; grp?: { label: string; n: number; title: string }; sub?: SubRowInfo }
  | { key: string; kind: 'attr'; e: EntitySnap; aid: string; label: string; phys: string; lv: number }
  | { key: string; kind: 'rel' | 'prel'; rel: TreeRel; label: string; meta: string; lv: number }
  | { key: string; kind: 'cons' | 'ix'; ck: 'PK' | 'FK' | 'UK' | 'IX'; label: string; ent: string; lv: number }
  | { key: string; kind: 'trash'; grp: string; label: string; meta: string; lv: number }
  | { key: string; kind: 'term'; label: string; abbr: string; dom: string; ents: string[]; lv: number }
  | { key: string; kind: 'dom'; label: string; ents: string[]; lv: number };

export interface Item {
  id: string;
  label: string;
  edit?: boolean;
  danger?: boolean;
  key?: string;
  why?: string | null;
  /** 목업 표시 항목 — 누르면 이 안내만 토스트(목업 app.js 3407 · 3445 툴팁) */
  mock?: string;
}

const nameOf = (d: TreeData, id: string) => d.entities.find((e) => e.id === id)?.name ?? id;

/** 서버 판정 열쇠(std-align 속성 행 — 같은 속성 id가 여러 엔터티에 있어도 그 엔터티 행만) */
export const judgedKey = (entityId: string, attrId: string): string => `${entityId}\u0000${attrId}`;

/**
 * 속성 표준 상태에 서버 판정(std-align)을 입힌다 — 판정이 있으면 그것, 없으면 문서 표시(AttrSnap.s). 표 보기(AttrGrid)와 같은 기준.
 * 가져온 모델은 문서에 표시가 없어 이것이 없으면 트리 ‘표준 용어 · 도메인’이 비었다(BH-model-389 · 390 — 목업 3088은 판정 s ok).
 */
/**
 * 판정 하나 — 상태만(글자) 또는 상태 + 사전 도메인 이름(표준 용어의 도메인 — 문서 값보다 우선).
 * sig · name = 그 판정을 낸 입력(TPG6F36-01) — sig = 서버 행의 판정 입력 지문(std-align sig), name = 판정한 속성 이름(sig 없는 행 · 이름 판정).
 * 입력이 달린 판정은 지금 문서 속성의 입력과 같을 때만 입힌다(이름을 바꾸면 옛 이름의 용어 · 도메인이 새 이름에 붙지 않게 — AttrGrid 지문 검사와 같은 원칙, 설계 §13.3).
 */
export type Judged = string | { s: string; dom?: string | null; sig?: string; name?: string };

/** 판정이 지금 속성 입력과 같은가 — sig가 있고 문서 지문(sigs)을 알면 지문으로, 아니면 이름으로. 입력이 없는 판정은 그대로 참 */
export function judgedFresh(a: { id: string; name: string }, j: Judged | undefined, sigs?: ReadonlyMap<string, string> | null): boolean {
  if (!j || typeof j === 'string') return true;
  if (j.sig !== undefined && sigs) return sigs.get(a.id) === j.sig;
  if (j.name !== undefined) return j.name === a.name;
  return true;
}

/** 이 속성이 판정을 기다리는가 — 판정 행이 없거나 입력이 지금과 다름(트리 · 엔터티 패널 재조회 공통 규칙 — TPG6F36-01 · TP5G6F4-01) */
export const judgeWaits = (a: { id: string; name: string }, j: Judged | undefined, sigs?: ReadonlyMap<string, string> | null): boolean => j === undefined || !judgedFresh(a, j, sigs);

/** 판정을 기다리는 자기 영역 속성 수 — 판정이 없거나 입력이 지금과 다른 속성(트리 재조회 여부 — TPG6F36-01) */
export function judgedWaiting(ents: readonly EntitySnap[], judged: ReadonlyMap<string, Judged> | null | undefined, sigs?: ReadonlyMap<string, string> | null): number {
  let n = 0;
  for (const e of ents) {
    if (e.ref) continue;
    for (const a of e.attrs) if (judgeWaits(a, judged?.get(judgedKey(e.id, a.id)), sigs)) n += 1;
  }
  return n;
}

export function withJudged(ents: readonly EntitySnap[], judged: ReadonlyMap<string, Judged> | null | undefined, sigs?: ReadonlyMap<string, string> | null): EntitySnap[] {
  if (!judged || !judged.size) return ents as EntitySnap[];
  return ents.map((e) => {
    let hit = false;
    const attrs = e.attrs.map((a) => {
      const j0 = judged.get(judgedKey(e.id, a.id));
      // 입력이 지금과 다른 판정(이름을 바꾼 뒤 아직 다시 판정 전)은 입히지 않고 문서 표시로(TPG6F36-01)
      const j = judgedFresh(a, j0, sigs) ? j0 : undefined;
      const s = typeof j === 'string' ? j : j?.s;
      // 사전 도메인이 문서의 (옛) 도메인보다 우선 — F-815
      const dom = typeof j === 'object' && j.dom && j.dom !== a.dom ? j.dom : null;
      if (!isDocStdStatus(s) || (s === a.s && !dom)) return a;
      hit = true;
      return dom ? { ...a, s, dom } : { ...a, s };
    });
    return hit ? { ...e, attrs } : e;
  });
}

/** 이름 판정(std-align judge — 목록을 아직 짓는 중일 때) → 판정 열쇠 맵. 문서 표시가 없는 자기 영역 속성만 */
export function judgedByName(ents: readonly EntitySnap[], byName: ReadonlyMap<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of ents) {
    if (e.ref) continue;
    for (const a of e.attrs) {
      const s = a.s ? undefined : byName.get(a.name);
      if (s !== undefined) out.set(judgedKey(e.id, a.id), s);
    }
  }
  return out;
}

/** 표준 용어(표준 · 물리명 있는 속성 — 목업 3088) · 도메인 */
export function stdOf(d: TreeData): { terms: Array<{ name: string; abbr: string; dom: string; ents: string[] }>; doms: Array<{ name: string; ents: string[] }> } {
  const used = new Map<string, Set<string>>();
  const tmap = new Map<string, { name: string; abbr: string; dom: string }>();
  for (const e of d.entities) {
    if (e.ref) continue;
    for (const a of e.attrs) {
      if (!used.has(a.name)) used.set(a.name, new Set());
      used.get(a.name)!.add(e.id);
      if (!(a.s === 'ok' || (!a.s && a.term)) || !a.phys || a.phys === '—' || tmap.has(a.name)) continue;
      tmap.set(a.name, { name: a.name, abbr: a.phys, dom: a.dom ?? '' });
    }
  }
  const terms = [...tmap.values()].sort((x, y) => x.name.localeCompare(y.name, 'ko')).map((t) => ({ ...t, ents: [...(used.get(t.name) ?? [])] }));
  const dm = new Map<string, Set<string>>();
  for (const t of terms) {
    if (!t.dom || t.dom === '—') continue;
    if (!dm.has(t.dom)) dm.set(t.dom, new Set());
    t.ents.forEach((id) => dm.get(t.dom)!.add(id));
  }
  return { terms, doms: [...dm.entries()].map(([name, s]) => ({ name, ents: [...s] })) };
}

/* ---------- 찾기 · 거르기 · 준수 표시 ---------- */
/** 거르기(목업 flt) — 미준수만 · 예외 있는 것만 · 참조 숨기기 · 분류 */
export interface Flt {
  bad: boolean;
  ex: boolean;
  noref: boolean;
  cls: '' | 'M' | 'A' | 'H' | 'K';
}
export const NO_FLT: Flt = { bad: false, ex: false, noref: false, cls: '' };
/** 엔터티 분류 — 이름 · 설명(목업 KIND 3161) */
const KIND: Record<'M' | 'K' | 'A' | 'H', [string, string]> = {
  M: ['기준 정보', '고객 · 품목 · 사원처럼 오래 두고 쓰는 정보와 그 하위 정보'],
  K: ['코드 · 분류', '분류 체계 · 직급 같은 기준 코드'],
  A: ['거래', '주문 · 발주 · 전표처럼 업무가 일어날 때마다 쌓이는 정보'],
  H: ['이력', '변경 · 상태 기록'],
};
export const fltText = (f: Flt): string => [f.bad && '미준수만', f.ex && '예외 있는 것만', f.noref && '참조 숨김', f.cls && `${KIND[f.cls][0]}만`].filter(Boolean).join(' · ');

/** 찾기 일치 — 2글자 이하는 앞부분, 그보다 길면 어디든(대소문자 무시) */
export function hit(q: string, s: string | null | undefined): boolean {
  const v = q.trim().toUpperCase();
  if (!v || !s) return false;
  const t = s.toUpperCase();
  return v.length <= 2 ? t.startsWith(v) : t.includes(v);
}
/** 강조 — [앞, 일치, 뒤] */
export function markParts(s: string, q: string): [string, string, string] {
  const v = q.trim().toUpperCase();
  const i = v ? s.toUpperCase().indexOf(v) : -1;
  return i < 0 ? [s, '', ''] : [s.slice(0, i), s.slice(i, i + v.length), s.slice(i + v.length)];
}

export const noPhys = (p: string | null | undefined): boolean => !p || p === '—';
/** 미준수 수 — 물리명 없음 + 조합 가능 · 미등록 속성(목업 entBad) */
export const entBad = (e: EntitySnap): number => (e.ref ? 0 : (noPhys(e.phys) ? 1 : 0) + e.attrs.filter((a) => a.s === 'comb' || a.s === 'unreg').length);
export const entStat = (e: EntitySnap): 'ref' | 'bad' | 'ex' | 'ok' => (e.ref ? 'ref' : entBad(e) ? 'bad' : e.attrs.some((a) => a.s === 'ex') ? 'ex' : 'ok');
const STC: Partial<Record<string, string>> = { comb: '조합 가능', unreg: '미등록', ex: '예외', na: '비대상', req: '신청 중' };
export const attrStat = (a: AttrSnap): string => (a.s ? (STC[a.s] ?? '') : '');
const entStateText = (e: EntitySnap): string => ({ ref: '참조', bad: `미준수 ${entBad(e)}`, ex: '예외 있음', ok: '준수' })[entStat(e)];
export const passFlt = (e: EntitySnap, f: Flt): boolean =>
  (!f.bad || entBad(e) > 0) && (!f.ex || e.attrs.some((a) => a.s === 'ex')) && (!f.noref || !e.ref) && (!f.cls || e.cls === f.cls);

const entHit = (q: string, e: EntitySnap) => hit(q, e.name) || hit(q, e.phys);
const attrHit = (q: string, a: AttrSnap) => hit(q, a.name) || hit(q, a.phys);
/** 관계 — 논리는 관계명 · 두 엔터티 이름, 물리는 두 테이블 이름 */
const relHit = (q: string, r: TreeRel, d: TreeData) => {
  const ends = d.entities.filter((e) => e.id === r.from || e.id === r.to);
  return d.mode === 'P' ? ends.some((e) => hit(q, e.phys)) : hit(q, r.name) || ends.some((e) => hit(q, e.name));
};

/** 종류가 둘 이상이면 기준 정보 · 코드 · 거래 · 이력 차례로 묶는다(목업 groupEnts — 없으면 그대로) */
function groupEnts(own: readonly EntitySnap[]): Array<{ e: EntitySnap; grp?: { label: string; n: number; title: string } }> {
  const kinds = (['M', 'K', 'A', 'H'] as const).filter((k) => own.some((e) => e.cls === k));
  if (kinds.length < 2) return own.map((e) => ({ e }));
  const out = kinds.flatMap((k) => {
    const list = own.filter((e) => e.cls === k);
    return list.map((e, i) => (i ? { e } : { e, grp: { label: KIND[k][0], n: list.length, title: KIND[k][1] } }));
  });
  // 분류가 없는 엔터티는 숨기지 않고 뒤에 둔다
  return [...out, ...own.filter((e) => !kinds.some((k) => k === e.cls)).map((e) => ({ e }))];
}

export interface RowOpts {
  q?: string;
  flt?: Flt;
  /** 영역 이름이 찾는 말과 맞음 — 그 영역 것은 모두 보인다 */
  areaHit?: boolean;
}

/** 한 영역의 모든 행(펼친 엔터티만 속성까지) — 접힌 묶음을 거르는 것은 buildTree */
export function treeRows(d: TreeData, open: ReadonlySet<string>, o: RowOpts = {}): Row[] {
  const P = d.mode === 'P';
  const q = (o.q ?? '').trim();
  const flt = o.flt ?? NO_FLT;
  const all = !q || !!o.areaHit;
  /** 보기 · 관계를 모르는 자료(DDL · 산출물 · 표준 맞추기 화면이 올린 것 — ‘전체’ 보기조차 없다) */
  const partial = !d.views.length;
  const ents = d.entities.filter((e) => passFlt(e, flt));
  const rows: Row[] = [];
  if (!q && !partial) {
    rows.push({ key: 'vgrp', kind: 'folder', label: '다이어그램', count: String(d.views.length), lv: 1 });
    for (const v of d.views) rows.push({ key: `v:${v.id}`, kind: 'view', view: v.id, label: v.name, count: v.count, lv: 2 });
  }
  const shown = ents.filter((e) => all || entHit(q, e) || e.attrs.some((a) => attrHit(q, a)));
  const pushEnts = (key: 'egrp' | 'fgrp', label: string, list: ReturnType<typeof groupEnts>) => {
    if (!list.length && (q || key === 'fgrp')) return;
    rows.push({ key, kind: 'folder', label, count: String(list.length), lv: 1 });
    for (const { e, grp } of list) {
      const hits = q ? e.attrs.filter((a) => attrHit(q, a)) : [];
      const op = !e.ref && (hits.length > 0 || open.has(e.id));
      rows.push({ key: `e:${e.id}`, kind: 'entity', e, lv: 2, open: op, ...(grp ? { grp } : {}) });
      if (op) for (const a of q && !o.areaHit && !entHit(q, e) ? hits : e.attrs) rows.push({ key: `a:${a.id}`, kind: 'attr', e, aid: a.id, label: a.name, phys: a.phys, lv: 3 });
    }
  };
  pushEnts('egrp', P ? '테이블' : '엔터티', groupEnts(shown.filter((e) => !e.ref)));
  pushEnts('fgrp', '다른 영역에서 참조', shown.filter((e) => e.ref).map((e) => ({ e })));
  const byId = new Map(ents.map((e) => [e.id, e]));
  const live = d.rels.filter((r) => {
    return r.id && byId.has(r.from) && byId.has(r.to) && (all || relHit(q, r, d));
  });
  if (partial) {
    /* 관계를 모른다 — 묶음을 그리지 않는다 */
  } else if (!P) {
    if (live.length || !q) rows.push({ key: 'rgrp', kind: 'folder', label: '관계', count: String(live.length), lv: 1 });
    for (const r of live) rows.push({ key: `r:${r.id}`, kind: 'rel', rel: r, label: `${nameOf(d, r.from)} → ${nameOf(d, r.to)}`, meta: `${r.name ?? ''}${r.id && d.hiddenRels?.has(r.id) ? ' · 선 숨김' : ''}`, lv: 2 });
    // 서브타입 묶음(BH-_shell-089 · F-1232 · F-1245 — 목업 3124 ~ 3125): 논리 · 통합만, 슈퍼타입(참조 아님)마다 한 행. 하위는 살아 있는 것만(스냅샷)
    const subs = ents.filter((e) => e.sub && !e.ref && (all || entHit(q, e)));
    if (subs.length) {
      rows.push({ key: 'bgrp', kind: 'folder', label: '서브타입', count: String(subs.length), lv: 1 });
      for (const e of subs) {
        const kids = e.sub!.kids.map((k) => nameOf(d, k));
        rows.push({ key: `s:${e.id}`, kind: 'entity', e, lv: 2, open: false, sub: { kind: SUBTYPE_KIND_NAME[e.sub!.kind], n: kids.length, kids: kids.join(', ') } });
      }
    }
  } else {
    const pr = live.filter((r) => r.kind !== 'mn');
    const miss = pr.some((r) => r.miss && !r.noFk);
    if (pr.length || !q) rows.push({ key: 'prgrp', kind: 'folder', label: '관계 (FK)', count: String(pr.length), lv: 1, ...(miss ? { warn: true } : {}) });
    const phys = (id: string) => {
      const e = d.entities.find((x) => x.id === id);
      return e?.phys || e?.name || id;
    };
    for (const r of pr) rows.push({ key: `pr:${r.id}`, kind: 'prel', rel: r, label: `${phys(r.from)} → ${phys(r.to)}`, meta: r.noFk ? '제외' : r.miss ? '누락' : '반영', lv: 2 });
    if (!q) {
      const cons = (d.cons ?? []).filter((c) => c.kind !== 'IX'), ixs = (d.cons ?? []).filter((c) => c.kind === 'IX');
      const cnt = (k: string) => cons.filter((c) => c.kind === k).length;
      rows.push({ key: 'cgrp', kind: 'folder', label: `제약조건 · PK ${cnt('PK')} · FK ${cnt('FK')} · UK ${cnt('UK')}`, count: String(cons.length), lv: 1, ...(miss ? { warn: true } : {}) });
      // 행 열쇠 = 종류 · 테이블 · 이름 — 순번이면 앞 행이 지워질 때 다음 행이 열쇠를 이어받아 열린 메뉴의 대상이 바뀐다. 같은 것이 여럿이면(‘FK 제외’) 뒤에 번호
      const dup = new Map<string, number>();
      const ckey = (c: (typeof cons)[number]) => {
        const k = `${c.kind}:${c.ent}:${c.name}`, n = (dup.get(k) ?? 0) + 1;
        dup.set(k, n);
        return n > 1 ? `${k}#${n}` : k;
      };
      cons.forEach((c) => rows.push({ key: `c:${ckey(c)}`, kind: 'cons', ck: c.kind, label: c.name, ent: c.ent, lv: 2 }));
      rows.push({ key: 'igrp', kind: 'folder', label: '인덱스', count: String(ixs.length), lv: 1 });
      ixs.forEach((c) => rows.push({ key: `i:${ckey(c)}`, kind: 'ix', ck: 'IX', label: c.name, ent: c.ent, lv: 2 }));
    }
  }
  if (!q && d.trash && d.trash.length) {
    rows.push({ key: 'xgrp', kind: 'folder', label: '지운 항목', count: String(d.trash.length), lv: 1 });
    for (const t of d.trash) rows.push({ key: `x:${t.grp}`, kind: 'trash', grp: t.grp, label: t.label, meta: t.count, lv: 2 });
  }
  const s0 = stdOf({ ...d, entities: ents });
  const s = q ? pickStd(s0, q) : s0;
  if (!q || s.terms.length) {
    const unreg = ents.reduce((n, e) => n + (e.ref ? 0 : e.attrs.filter((a) => a.s === 'unreg').length), 0);
    rows.push({ key: 'sgrp', kind: 'folder', label: '표준 용어 · 도메인', count: `용어 ${s.terms.length} · 도메인 ${s.doms.length}${unreg ? ` · 미등록 ${unreg}` : ''}`, lv: 1 });
    rows.push({ key: 'tgrp', kind: 'folder', label: '용어', count: String(s.terms.length), lv: 2 });
    for (const t of s.terms) rows.push({ key: `t:${t.name}`, kind: 'term', label: t.name, abbr: t.abbr, dom: t.dom, ents: t.ents, lv: 3 });
    if (!q || s.doms.length) rows.push({ key: 'dgrp', kind: 'folder', label: '도메인', count: String(s.doms.length), lv: 2 });
    for (const m of s.doms) rows.push({ key: `d:${m.name}`, kind: 'dom', label: m.name, ents: m.ents, lv: 3 });
  }
  return rows;
}

/** 찾는 말과 맞는 용어와 그 도메인만 */
function pickStd(s: ReturnType<typeof stdOf>, q: string): ReturnType<typeof stdOf> {
  const terms = s.terms.filter((t) => hit(q, t.name) || hit(q, t.abbr));
  return { terms, doms: s.doms.filter((m) => terms.some((t) => t.dom === m.name)) };
}

/* ---------- 여러 영역 → 보이는 행 ---------- */
export interface TreeArea {
  area: Area;
  /** 아직 읽지 않았으면 null */
  data: TreeData | null;
}
export interface TreeNode {
  /** 지금 영역은 행 열쇠 그대로, 다른 영역은 `<영역>|<열쇠>`, 영역 행은 `area:<영역>` */
  id: string;
  /** 영역 안 열쇠(펼침 기억 — 영역 행은 'area') */
  nid: string;
  area: Area;
  data: TreeData | null;
  row: Row;
  lv: number;
  /** null = 펼칠 것이 없음 */
  open: boolean | null;
  parent: string | null;
  pos: number;
  size: number;
}
export interface TreeOpts {
  cur: string | null;
  q: string;
  flt: Flt;
  isOpen(area: string, nid: string, def: boolean): boolean;
  /** 모델 화면이 열려 있나(그 화면이 보기를 열어 두었으면 ‘다이어그램’을 펼쳐 시작) */
  onPage?: boolean;
}
/** 묶음의 처음 펼침 — 지금 영역의 엔터티, 보기를 열어 둔 다이어그램, FK가 빠진 관계(목업 def) */
function folderDef(r: Row, a: TreeArea, o: TreeOpts): boolean {
  if (a.area.id !== o.cur) return false;
  if (r.key === 'egrp') return true;
  if (r.key === 'vgrp') return !!o.onPage && !!a.data && a.data.viewId !== '' && a.data.viewId !== 'all';
  return r.key === 'prgrp' && r.kind === 'folder' && !!r.warn;
}

export function buildTree(areas: readonly TreeArea[], o: TreeOpts): TreeNode[] {
  const q = o.q.trim();
  const out: TreeNode[] = [];
  for (const a of areas) {
    const areaHit = hit(q, a.area.name);
    const openEnts = new Set((a.data?.entities ?? []).filter((e) => o.isOpen(a.area.id, `e:${e.id}`, false)).map((e) => e.id));
    const rows = a.data ? treeRows(a.data, openEnts, { q, flt: o.flt, areaHit }) : [];
    if (q && !areaHit && !rows.length) continue;
    const idOf = (k: string) => (a.area.id === o.cur ? k : `${a.area.id}|${k}`);
    const aid = `area:${a.area.id}`;
    const aOpen = q ? true : o.isOpen(a.area.id, 'area', a.area.id === o.cur);
    out.push({ id: aid, nid: 'area', area: a.area, data: a.data, row: { key: aid, kind: 'area', area: a.area, lv: 1 }, lv: 1, open: aOpen, parent: null, pos: 0, size: 0 });
    /** 지금 행의 조상 — [단계, id, 펼침] */
    const up: Array<{ lv: number; id: string; open: boolean }> = [{ lv: 1, id: aid, open: aOpen }];
    rows.forEach((r, i) => {
      const lv = r.lv + 1;
      while (up[up.length - 1]!.lv >= lv) up.pop();
      const hasKids = (rows[i + 1]?.lv ?? 0) > r.lv;
      const open =
        r.kind === 'folder' ? (hasKids ? (q ? true : o.isOpen(a.area.id, r.key, folderDef(r, a, o))) : null) : r.kind === 'entity' ? (r.e.ref || r.sub || !r.e.attrs.length ? null : r.open) : null;
      const vis = up.every((p) => p.open);
      if (vis) out.push({ id: idOf(r.key), nid: r.key, area: a.area, data: a.data, row: r, lv, open, parent: up[up.length - 1]!.id, pos: 0, size: 0 });
      up.push({ lv, id: idOf(r.key), open: open === true });
    });
  }
  const sib = new Map<string, TreeNode[]>();
  for (const n of out) {
    const list = sib.get(n.parent ?? '');
    if (list) list.push(n);
    else sib.set(n.parent ?? '', [n]);
  }
  for (const list of sib.values()) list.forEach((n, i) => ((n.pos = i + 1), (n.size = list.length)));
  return out;
}

/** ‘모두 펼치기 · 접기’가 바꿀 열쇠 — 그 행과 그 아래 모든 묶음 · 엔터티(접혀 있어 안 보이는 것도) */
export function foldKeys(n: TreeNode): string[] {
  if (!n.data) return [n.nid];
  const rows = treeRows(n.data, new Set(n.data.entities.map((e) => e.id)));
  const at = n.row.kind === 'area' ? -1 : rows.findIndex((r) => r.key === n.nid);
  const lv = at < 0 ? 0 : rows[at]!.lv;
  const under: string[] = [];
  for (let i = at + 1; i < rows.length && rows[i]!.lv > lv; i++) if (rows[i]!.kind === 'folder' || rows[i]!.kind === 'entity') under.push(rows[i]!.key);
  return [n.nid, ...under];
}

/** 찾은 수 — 트리에 보이는 행(treeRows — 같은 거르기) 가운데 찾는 말과 맞는 영역 · 엔터티 · 속성 · 관계 · 용어(화면 낭독기 ‘N건 찾음’) */
export function findCount(areas: readonly TreeArea[], q: string, flt: Flt): number {
  let n = 0;
  for (const { area, data } of areas) {
    const areaHit = hit(q, area.name);
    if (areaHit) n += 1;
    if (!data) continue;
    for (const r of treeRows(data, new Set(), { q, flt, areaHit })) {
      // 참조 엔터티는 속성 행이 없다 — 속성 때문에 보인 것은 그 엔터티 하나로 센다
      // 서브타입 묶음 행은 같은 엔터티를 한 번 더 보인 것 — 세지 않는다
      if (r.kind === 'entity' && r.sub) continue;
      if (r.kind === 'entity') n += entHit(q, r.e) || (r.e.ref && r.e.attrs.some((x) => attrHit(q, x))) ? 1 : 0;
      else if (r.kind === 'attr') n += hit(q, r.label) || hit(q, r.phys) ? 1 : 0;
      else if (r.kind === 'rel' || r.kind === 'prel') n += !areaHit || relHit(q, r.rel, data) ? 1 : 0;
      else if (r.kind === 'term') n += 1;
    }
  }
  return n;
}

export const UNPLACE_ALL = '전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요';
export const UNPLACE_OUT = '이 보기에 없습니다';
/** 모델 화면 밖의 트리 — 보기가 열려 있지 않다(목업 app.js 3393) */
export const HIDE_OFF_PAGE = '모델 화면에서 보기를 열고 정합니다';
export const FK_PK_WHY ='FK의 PK 여부는 관계 유형이 정합니다 — 관계에서 식별/비식별로 전환하세요';

/** 행의 메뉴 — 목업 app.js 3300 ~ 3345(이 화면에서 실행하는 항목만). onPage = 모델 화면이 열려 있나 */
export function menuOf(d: TreeData, r: Row, o: { onPage?: boolean; here?: HereRef | null; srcConfirmed?: boolean } = {}): Item[] {
  const editWhy = d.editWhy;
  const ed = (id: string, label: string, o: Partial<Item> = {}): Item | null => (editWhy === 'hidden' ? null : { id, label, edit: true, why: editWhy, ...o });
  const L: Array<Item | null> = [];
  if (r.kind === 'entity' || r.kind === 'attr') {
    const ref = r.e.ref ? '다른 영역에서 참조한 객체 — 원본 영역에서만 고칠 수 있습니다' : null;
    // 모델 화면이 연 영역과 다른 영역의 실체 엔터티 — ‘지금 영역(<영역>)에 참조 추가’(목업 app.js 3379 · BH-model-415)
    if (r.kind === 'entity' && o.here && !r.e.ref) L.push({ id: 'addref', label: `지금 영역(${o.here.name})에 참조 추가`, why: hereWhy(o.here, d.area, r.e.id, o.srcConfirmed ?? true, d.areaName) });
    L.push({ id: 'select', label: '선택' }, { id: 'fit', label: '위치 맞춤' });
    if (r.kind === 'entity') {
      const all = d.viewId === 'all';
      const unWhy = o.onPage === false ? UNPLACE_OFF_PAGE : all ? UNPLACE_ALL : !d.inView.has(r.e.id) ? UNPLACE_OUT : (editWhy ?? null);
      if (r.e.ref) {
        // 참조 사본 — 원본의 새 확정본이 있을 때만 갱신(목업 app.js 3376 ~ 3378 · BH-model-407)
        const ver = r.e.ref.ver ?? 0, last = d.refLatest?.get(r.e.ref.area) ?? null, st = last !== null && last > ver ? last : null;
        L.push({ id: 'src', label: '원본 열기' });
        L.push(ed('refresh', st ? `갱신 · 원본 v${st} 확정본으로` : '갱신', { why: editWhy ?? (st ? null : `원본 v${ver || '?'} 확정본과 같습니다 — 갱신할 것이 없습니다`) }));
      }
      const P = d.mode === 'P';
      L.push(
        ed('rename', '이름 바꾸기', { key: 'F2', why: editWhy ?? ref }),
        ed('addattr', P ? '컬럼 추가' : '속성 추가', { key: 'Insert', why: editWhy ?? ref }),
        ...(r.e.ref ? [] : [{ id: 'std', label: '표준 맞추기' }, { id: 'ddl', label: 'DDL 미리보기' }]),
        { id: 'used', label: '사용처 (관계)' },
        ed('place', '보기에 배치…'),
        ed('unplace', '보기에서 빼기', { why: unWhy }),
        { id: 'grid', label: '표 보기 · 일괄 편집' },
        ...(r.e.ref ? [] : [ed('moveto', '다른 영역으로 옮기기…')]),
        ed('delete', r.e.ref ? '참조 해제' : P ? '테이블 삭제' : '엔터티 삭제', { key: 'Delete', danger: true }),
      );
    } else {
      const a = r.e.attrs.find((x) => x.id === r.aid);
      const grp = r.e.attrs.filter((x) => !!x.pk === !!a?.pk);
      const gi = a ? grp.indexOf(a) : -1;
      const kind = a?.pk ? '식별자' : '일반 속성';
      const w = editWhy ?? ref;
      const isFk = !!a && d.rels.some((x) => x.to === r.e.id && x.fkAttrs?.includes(a.id));
      L.push(
        ed('rename', '이름 바꾸기', { key: 'F2', why: w }),
        ed('up', '위로', { key: 'Alt+↑', why: w || (gi <= 0 ? `이미 ${kind} 중 맨 위입니다` : null) }),
        ed('down', '아래로', { key: 'Alt+↓', why: w || (gi >= grp.length - 1 ? `이미 ${kind} 중 맨 아래입니다` : null) }),
        ed('pk', a?.pk ? '식별자(PK)에서 빼기' : '식별자(PK)로 지정', { why: w || (isFk ? FK_PK_WHY : null) }),
        { id: 'dict', label: '사전에서 보기' },
        ...(a?.s === 'unreg' || a?.s === 'comb' ? [{ id: 'std', label: '표준 맞추기' }] : []),
        ed('delete', d.mode === 'P' ? '컬럼 삭제' : '속성 삭제', { key: 'Delete', danger: true, why: w }),
      );
    }
  } else if (r.kind === 'view') {
    const all = r.view === 'all';
    L.push({ id: 'vopen', label: r.view === d.viewId ? '열기 · 보는 중' : '열기' }, ed('vren', '이름 바꾸기', { key: 'F2', why: all ? '전체 보기는 이름을 바꿀 수 없습니다' : editWhy }), ed('vdup', '복제'), ed('delete', '보기 삭제', { key: 'Delete', danger: true, why: all ? '전체 보기는 지울 수 없습니다' : editWhy }));
  } else if (r.kind === 'rel') {
    const x = r.rel;
    L.push({ id: 'select', label: '선택 · 관계 정보' }, { id: 'fit', label: '위치 맞춤' });
    if (x.kind === 'mn') L.push(ed('mn', 'M:N 해소'));
    else if (x.from !== x.to) L.push(ed('ident', x.kind === 'id' ? '비식별로 전환' : '식별로 전환'));
    L.push(ed('hideline', x.id && d.hiddenRels?.has(x.id) ? '관계선 다시 보이기' : '관계선만 숨기기', { why: o.onPage === false ? HIDE_OFF_PAGE : editWhy }));
    if (x.miss) L.push(ed('mkfk', 'FK 만들기'));
    L.push(ed('delrel', '관계 삭제', { key: 'Delete', danger: true }));
  } else if (r.kind === 'prel') {
    L.push({ id: 'select', label: '관계 선택' }, { id: 'ddl', label: 'DDL 미리보기' });
    if (r.rel.miss) L.push(ed('mkfk', 'FK 만들기 (게이트 A)'));
    L.push({ id: 'rule', label: '이름 규칙 다시 적용', mock: RULE_MOCK });
  } else if (r.kind === 'cons' || r.kind === 'ix') L.push({ id: 'select', label: '테이블 선택' }, { id: 'ddl', label: 'DDL 미리보기' });
  else if (r.kind === 'trash') L.push({ id: 'trashopen', label: '지운 항목 보기' }, ed('trestore', '되살리기 (같은 id)'), ed('tpurge', '완전히 지우기…', { danger: true }));
  else if (r.kind === 'term') L.push({ id: 'dict', label: '사전에서 보기' }, { id: 'hl', label: '사용 엔터티 강조' }, { id: 'std', label: '모델에 최신 표준 다시 적용' }, { id: 'dreq', label: '사전 변경 신청' });
  else if (r.kind === 'dom') L.push({ id: 'dict', label: '사전에서 보기' }, { id: 'hl', label: '사용 엔터티 강조' });
  else if (r.key === 'vgrp') L.push(ed('vnew', '새 보기'));
  else if (r.key === 'egrp') L.push(ed('newent', d.mode === 'P' ? '새 테이블' : '새 엔터티', { key: 'E' }), { id: 'grid', label: '표 보기 · 일괄 편집' });
  else if (r.key === 'rgrp') L.push(ed('newrel', '새 관계', { key: 'R' }));
  else if (r.key === 'xgrp') L.push({ id: 'trashopen', label: '지운 항목 모두 보기' });
  else if (r.key === 'sgrp' || r.key === 'tgrp') L.push({ id: 'dictopen', label: '사전 화면 열기' }, { id: 'cand', label: '후보 큐 보기' });
  if (r.kind === 'folder') L.push(...FOLD);
  return L.filter((x): x is Item => !!x);
}
const FOLD: readonly Item[] = [
  { id: 'expand', label: '모두 펼치기' },
  { id: 'collapse', label: '모두 접기' },
];
export const UNPLACE_OFF_PAGE = '모델 화면에서 보기를 열고 뺍니다';
/** 모델 화면이 연 영역(참조를 넣을 곳) — 트리 ‘지금 영역(<영역>)에 참조 추가’ 판정 재료 */
export interface HereRef {
  area: string;
  name: string;
  /** 그 영역의 편집 막힘(areaEditWhy — 'hidden' = 편집 역할 없음) */
  editWhy: TreeData['editWhy'];
  /** 그 영역 문서의 참조 사본 원본(영역 · id) */
  refs: ReadonlyArray<{ area: string; id: string }>;
}
/** 목업 app.js 3356 hereWhy — 조회 전용 · 권한 없음 · 원본 확정본 없음(srcConfirmed — 원본 영역 판 상태, TP5105-07) · 이미 참조.
 *  확정본에 그 엔터티가 있는지는 실행할 때 서버 후보로 본다 */
export function hereWhy(h: HereRef, srcArea: string, id: string, srcConfirmed = true, srcName = '원본'): string | null {
  if (h.editWhy === 'hidden') return '지금 영역을 편집할 권한이 없습니다';
  if (h.editWhy) return `${josa(h.name, '이/가')} 조회 전용이라 참조를 더할 수 없습니다`;
  if (!srcConfirmed) return `${srcName}에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다`;
  if (h.refs.some((x) => x.area === srcArea && x.id === id)) return '이미 지금 영역에서 참조하고 있습니다';
  return null;
}
/** 아직 없는 기능(P5 · P6) — 흐리게 + 이유 */
export const AREA_LATER = '영역 옮기기 · 복제 · 사용 중지 · 삭제는 아직 준비 중입니다';
/** 관계 FK ‘이름 규칙 다시 적용’ — 목업 표시 항목(app.js 3396 · BH-_shell-102) */
export const RULE_MOCK = '제약조건 이름을 명명 템플릿대로 다시 만듭니다(목업) — 시스템 설정 › 명명 템플릿';
export const ADMIN_ONLY ='Admin만 할 수 있습니다';

export interface AreaCtx {
  me: Me;
  today: string;
  sysName: string;
}
/** 영역의 편집 명령을 막는 이유(목업 editWhy) — null = 편집 가능 · 'hidden' = 편집 역할 없음(R-17 — 명령을 숨긴다) */
export function areaEditWhy(a: Area, c: AreaCtx): TreeData['editWhy'] {
  const base = accessFor(c.me, 'model.edit', c.today);
  if (base.state === 'hidden') return 'hidden';
  if (base.state === 'dim') return base.reason;
  if (a.version.state === 'review') return REVIEW_WHY;
  if (a.version.state === 'confirmed') return CONFIRMED_WHY;
  const actor = meToActor(c.me);
  if (!canUser({ ...rulesCtxFor(actor, c.today), systemOfArea: (x) => (x === a.id ? a.systemCode : null) }, actor, 'model.edit', { area: a.id })) return `담당 시스템에 ${c.sysName} 영역이 없어 조회만 할 수 있습니다`;
  return null;
}
export const REVIEW_WHY = '결재 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 편집하세요';
export const CONFIRMED_WHY = '확정본은 고칠 수 없습니다 — 다음 작업 버전에서 편집하세요';
export const SNAP_WHY = '제출본은 조회 전용입니다';

/** 영역 행 메뉴(목업 menuOf area 3349) */
export function areaMenu(a: Area, c: AreaCtx): Item[] {
  const edit = areaEditWhy(a, c);
  const info = areaInfoAccess(c.me, a, c.today);
  const actor = meToActor(c.me);
  const rc = rulesCtxFor(actor, c.today);
  const hist = a.version.state === 'confirmed' || a.version.baseVer !== null;
  return [
    { id: 'open', label: '모델 열기' },
    { id: 'std', label: '표준 맞추기' },
    { id: 'ddl', label: 'DDL 만들기' },
    { id: 'outputs', label: '산출물' },
    { id: 'hist', label: '결재함 열기' },
    ...(edit === 'hidden' ? [] : [{ id: 'vnew', label: '보기 추가', edit: true, why: edit }]),
    ...(info.state === 'hidden' ? [] : [{ id: 'areaedit', label: '영역 정보 수정…', why: info.state === 'dim' ? info.reason : null }]),
    { id: 'areamove', label: '다른 시스템으로 옮기기 · 복제…', why: canUser(rc, actor, 'settings') ? AREA_LATER : ADMIN_ONLY },
    { id: 'areaoff', label: hist ? '사용 중지…' : '삭제(30일 보관)…', why: canUser(rc, actor, 'area.manage') ? AREA_LATER : ADMIN_ONLY },
    ...FOLD,
  ];
}

/** 접근 이름(목업 aria — 묶음은 ‘<이름> <개수>’) */
export function ariaOf(r: Row): string | undefined {
  if (r.kind === 'area') return `${r.area.name}, ${r.area.version.state === 'review' ? '검토' : r.area.version.state === 'confirmed' ? '확정' : `v${r.area.version.ver}`}`;
  if (r.kind === 'entity' && r.sub) return `${r.e.name} 서브타입 ${r.sub.kind}`;
  if (r.kind === 'entity') return `${r.e.name}${noPhys(r.e.phys) ? '' : ` ${r.e.phys}`}, ${entStateText(r.e)}`;
  if (r.kind === 'attr') {
    const a = r.e.attrs.find((x) => x.id === r.aid);
    const st = a ? attrStat(a) : '';
    return `${r.label}${a?.pk ? ', PK' : ''}${st ? `, ${st}` : ''}`;
  }
  if (r.kind === 'view') return `${r.label}, 엔터티 ${r.count}`;
  if (r.kind === 'folder') return r.count != null ? `${r.label} ${r.count}` : undefined;
  if (r.kind === 'trash') return `${r.label}, ${r.meta}`;
  if (r.kind === 'term') return `용어 ${r.label}, ${r.abbr}`;
  if (r.kind === 'dom') return `도메인 ${r.label}, 엔터티 ${r.ents.length}`;
  return undefined;
}
