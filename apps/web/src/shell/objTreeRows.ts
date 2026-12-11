/**
 * 모델 트리 객체 행 · 메뉴(순수 — T-P2-G6F09). 목업 app.js drawTree 3030 ~ 3100 · menuOf 3300 ~ 3345.
 * - 묶음 차례: 다이어그램 보기 · 엔터티 · 관계(물리: 관계 (FK) · 제약조건) · 지운 항목 · 표준 용어 · 도메인(용어 · 도메인).
 * - 메뉴: 역할 없음 = 숨김(editWhy 'hidden'), 지금 못 함 = 흐리게 + 이유(R-17). 보기에서 빼기 · 위로 · 아래로 · PK는 목업과 같은 이유.
 */
import { isDocStdStatus, type EntitySnap } from '@neodb/model-doc';
import type { TreeData, TreeRel } from './treeCmdBus';

export type FolderId = 'vgrp' | 'egrp' | 'rgrp' | 'prgrp' | 'cgrp' | 'xgrp' | 'sgrp' | 'tgrp' | 'dgrp';
export type Row =
  | { key: FolderId; kind: 'folder'; label: string; count: string | null; lv: number }
  | { key: string; kind: 'view'; view: string; label: string; count: number; lv: number }
  | { key: string; kind: 'entity'; e: EntitySnap; lv: number; open: boolean }
  | { key: string; kind: 'attr'; e: EntitySnap; aid: string; label: string; phys: string; lv: number }
  | { key: string; kind: 'rel' | 'prel'; rel: TreeRel; label: string; meta: string; lv: number }
  | { key: string; kind: 'cons'; ck: 'PK' | 'FK' | 'UK'; label: string; ent: string; lv: number }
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

/** 판정을 기다리는 자기 영역 속성 수 — 판정이 없거나 입력이 지금과 다른 속성(트리 재조회 여부 — TPG6F36-01) */
export function judgedWaiting(ents: readonly EntitySnap[], judged: ReadonlyMap<string, Judged> | null | undefined, sigs?: ReadonlyMap<string, string> | null): number {
  let n = 0;
  for (const e of ents) {
    if (e.ref) continue;
    for (const a of e.attrs) {
      const j = judged?.get(judgedKey(e.id, a.id));
      if (j === undefined || !judgedFresh(a, j, sigs)) n += 1;
    }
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

export function treeRows(d: TreeData, open: ReadonlySet<string>): Row[] {
  const P = d.mode === 'P';
  const rows: Row[] = [{ key: 'vgrp', kind: 'folder', label: '다이어그램 보기', count: null, lv: 1 }];
  for (const v of d.views) rows.push({ key: `v:${v.id}`, kind: 'view', view: v.id, label: v.name, count: v.count, lv: 2 });
  rows.push({ key: 'egrp', kind: 'folder', label: `${P ? '테이블' : '엔터티'} ${d.entities.length}`, count: null, lv: 1 });
  for (const e of d.entities) {
    const o = open.has(e.id);
    rows.push({ key: `e:${e.id}`, kind: 'entity', e, lv: 2, open: o });
    if (o) for (const a of e.attrs) rows.push({ key: `a:${a.id}`, kind: 'attr', e, aid: a.id, label: a.name, phys: a.phys, lv: 3 });
  }
  const live = d.rels.filter((r) => r.id && d.entities.some((e) => e.id === r.from) && d.entities.some((e) => e.id === r.to));
  if (!P) {
    rows.push({ key: 'rgrp', kind: 'folder', label: '관계', count: String(live.length), lv: 1 });
    for (const r of live) rows.push({ key: `r:${r.id}`, kind: 'rel', rel: r, label: `${nameOf(d, r.from)} → ${nameOf(d, r.to)}`, meta: r.name ?? '', lv: 2 });
  } else {
    const pr = live.filter((r) => r.kind !== 'mn');
    rows.push({ key: 'prgrp', kind: 'folder', label: '관계 (FK)', count: String(pr.length), lv: 1 });
    const phys = (id: string) => {
      const e = d.entities.find((x) => x.id === id);
      return e?.phys || e?.name || id;
    };
    for (const r of pr) rows.push({ key: `pr:${r.id}`, kind: 'prel', rel: r, label: `${phys(r.from)} → ${phys(r.to)}`, meta: r.noFk ? '제외' : r.miss ? '누락' : '반영', lv: 2 });
    const cons = d.cons ?? [];
    const cnt = (k: string) => cons.filter((c) => c.kind === k).length;
    rows.push({ key: 'cgrp', kind: 'folder', label: `제약조건 · PK ${cnt('PK')} · FK ${cnt('FK')} · UK ${cnt('UK')}`, count: String(cons.length), lv: 1 });
    cons.forEach((c, i) => rows.push({ key: `c:${i}`, kind: 'cons', ck: c.kind, label: c.name, ent: c.ent, lv: 2 }));
  }
  if (d.trash && d.trash.length) {
    rows.push({ key: 'xgrp', kind: 'folder', label: '지운 항목', count: String(d.trash.length), lv: 1 });
    for (const t of d.trash) rows.push({ key: `x:${t.grp}`, kind: 'trash', grp: t.grp, label: t.label, meta: t.count, lv: 2 });
  }
  const s = stdOf(d);
  rows.push({ key: 'sgrp', kind: 'folder', label: '표준 용어 · 도메인', count: `용어 ${s.terms.length} · 도메인 ${s.doms.length}`, lv: 1 });
  rows.push({ key: 'tgrp', kind: 'folder', label: '용어', count: String(s.terms.length), lv: 2 });
  for (const t of s.terms) rows.push({ key: `t:${t.name}`, kind: 'term', label: t.name, abbr: t.abbr, dom: t.dom, ents: t.ents, lv: 3 });
  rows.push({ key: 'dgrp', kind: 'folder', label: '도메인', count: String(s.doms.length), lv: 2 });
  for (const m of s.doms) rows.push({ key: `d:${m.name}`, kind: 'dom', label: m.name, ents: m.ents, lv: 3 });
  return rows;
}

export const UNPLACE_ALL = '전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요';
export const UNPLACE_OUT = '이 보기에 없습니다';
/** 모델 화면 밖의 트리 — 보기가 열려 있지 않다(목업 app.js 3393) */
export const HIDE_OFF_PAGE = '모델 화면에서 보기를 열고 정합니다';
export const FK_PK_WHY ='FK의 PK 여부는 관계 유형이 정합니다 — 관계에서 식별/비식별로 전환하세요';

/** 행의 메뉴 — 목업 app.js 3300 ~ 3345(이 화면에서 실행하는 항목만). onPage = 모델 화면이 열려 있나 */
export function menuOf(d: TreeData, r: Row, o: { onPage?: boolean } = {}): Item[] {
  const editWhy = d.editWhy;
  const ed = (id: string, label: string, o: Partial<Item> = {}): Item | null => (editWhy === 'hidden' ? null : { id, label, edit: true, why: editWhy, ...o });
  const L: Array<Item | null> = [];
  if (r.kind === 'entity' || r.kind === 'attr') {
    const ref = r.e.ref ? '다른 영역에서 참조한 객체 — 원본 영역에서만 고칠 수 있습니다' : null;
    L.push({ id: 'fit', label: '맞춤' });
    if (r.kind === 'entity') {
      const all = d.viewId === 'all';
      const unWhy = all ? UNPLACE_ALL : !d.inView.has(r.e.id) ? UNPLACE_OUT : (editWhy ?? null);
      if (r.e.ref) {
        // 참조 사본 — 원본의 새 확정본이 있을 때만 갱신(목업 app.js 3376 ~ 3378 · BH-model-407)
        const ver = r.e.ref.ver ?? 0, last = d.refLatest?.get(r.e.ref.area) ?? null, st = last !== null && last > ver ? last : null;
        L.push(ed('refresh', st ? `갱신 · 원본 v${st} 확정본으로` : '갱신', { why: editWhy ?? (st ? null : `원본 v${ver || '?'} 확정본과 같습니다 — 갱신할 것이 없습니다`) }));
      }
      L.push({ id: 'used', label: '사용처 (관계)' });
      L.push(
        ed('rename', '이름 바꾸기', { key: 'F2', why: editWhy ?? ref }),
        ed('addattr', '속성 추가', { why: editWhy ?? ref }),
        ed('place', '보기에 배치…'),
        ed('unplace', '보기에서 빼기', { why: unWhy }),
        { id: 'grid', label: '표 보기 · 일괄 편집' },
        ed('delete', '엔터티 삭제', { key: 'Delete', danger: true }),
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
        ed('delete', '속성 삭제', { key: 'Delete', danger: true, why: w }),
      );
    }
  } else if (r.kind === 'view') {
    const all = r.view === 'all';
    L.push({ id: 'vopen', label: r.view === d.viewId ? '열기 · 보는 중' : '열기' }, ed('vren', '이름 바꾸기', { key: 'F2', why: all ? '전체 보기는 이름을 바꿀 수 없습니다' : editWhy }), ed('vdup', '복제'), ed('delete', '보기 삭제', { key: 'Delete', danger: true, why: all ? '전체 보기는 지울 수 없습니다' : editWhy }));
  } else if (r.kind === 'rel') {
    const x = r.rel;
    L.push({ id: 'select', label: '선택 · 관계 정보' });
    if (x.kind !== 'mn' && x.from !== x.to) L.push(ed('ident', x.kind === 'id' ? '비식별로 전환' : '식별로 전환'));
    L.push(ed('hideline', x.id && d.hiddenRels?.has(x.id) ? '관계선 다시 보이기' : '관계선만 숨기기', { why: o.onPage === false ? HIDE_OFF_PAGE : editWhy }));
    if (x.miss) L.push(ed('mkfk', 'FK 만들기'));
    L.push(ed('delrel', '관계 삭제', { key: 'Delete', danger: true }));
  } else if (r.kind === 'prel') {
    L.push({ id: 'select', label: '관계 선택' });
    if (r.rel.miss) L.push(ed('mkfk', 'FK 만들기 (게이트 A)'));
  } else if (r.kind === 'cons') L.push({ id: 'select', label: '테이블 선택' });
  else if (r.kind === 'trash') L.push({ id: 'trashopen', label: '지운 항목 보기' });
  else if (r.kind === 'term') L.push({ id: 'dict', label: '사전에서 보기' }, { id: 'hl', label: '사용 엔터티 강조' });
  else if (r.kind === 'dom') L.push({ id: 'dict', label: '사전에서 보기' }, { id: 'hl', label: '사용 엔터티 강조' });
  else if (r.key === 'vgrp') L.push(ed('vnew', '새 보기'));
  else if (r.key === 'egrp') L.push(ed('newent', d.mode === 'P' ? '새 테이블' : '새 엔터티', { key: 'E' }), { id: 'grid', label: '표 보기 · 일괄 편집' });
  else if (r.key === 'rgrp') L.push(ed('newrel', '새 관계', { key: 'R' }));
  else if (r.key === 'xgrp') L.push({ id: 'trashopen', label: '지운 항목 모두 보기' });
  return L.filter((x): x is Item => !!x);
}

/** 접근 이름(목업 aria — 묶음은 ‘<이름> <개수>’) */
export function ariaOf(r: Row): string | undefined {
  if (r.kind === 'folder') return r.count != null ? `${r.label} ${r.count}` : undefined;
  if (r.kind === 'trash') return `${r.label}, ${r.meta}`;
  if (r.kind === 'term') return `용어 ${r.label}, ${r.abbr}`;
  if (r.kind === 'dom') return `도메인 ${r.label}, 엔터티 ${r.ents.length}`;
  return undefined;
}
