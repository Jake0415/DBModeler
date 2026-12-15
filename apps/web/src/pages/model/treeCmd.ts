/**
 * 트리 객체 명령 실행기(T-P2-406g · 목업 model.html runTreeCmd 3311 ~ 3358) — 순수: 명령 · 대상 → 화면 함수 호출.
 * 캔버스 · 속성 표와 같은 함수(같은 확인 · 같은 되돌리기)를 부르고, 대상은 실행 순간 이름으로 다시 찾는다(BH-model-416).
 * 관계 쪽 명령(관계선 숨기기 · FK 만들기 · 식별 전환 · 관계 삭제 · M:N 해소)은 relOp 하나로. 다른 영역으로 옮기기는 옮기기 창(T-P5-105).
 */
import type { AttrSnap, EntitySnap, LiveItems } from '@neodb/model-doc';
import type { TreeCmd } from '../../shell/treeCmdBus';

export interface TreeCmdDeps {
  items: LiveItems;
  viewId: string;
  /** 실행 순간 편집 판정 — 막히면 토스트를 띄우고 false */
  guard(): boolean;
  toast(text: string, type: 'info' | 'danger' | 'success'): void;
  closeGrid(): void;
  openGrid(): void;
  setTool(t: 'entity'): void;
  /** 그 엔터티를 고르고 보이게(지금 보기에 없으면 화면이 알아서) */
  focusEnt(id: string): void;
  renameEnt(id: string): void;
  renameAttr(eid: string, aid: string): void;
  addAttr(eid: string): void;
  deleteEnt(id: string): void;
  setView(id: string): void;
  newView(copyOf?: string): void;
  renameView(id: string): void;
  deleteView(id: string): void;
  placeIn(eid: string): void;
  unplace(eid: string): void;
  /** 참조를 원본 새 확정본으로(엔터티 패널 [원본 v<n>로 갱신]과 같음 — 407) */
  refreshRef(eid: string): void;
  /** 다른 영역으로 옮기기 창 열기(T-P5-105 · BH-model-419 — 목업 model.html 3526) */
  moveTo(eid: string): void;
  /** 속성 표의 같은 동작(위로 · 아래로 · PK · 삭제 — 같은 확인 띠 · 같은 되돌리기, BH-model-403 · 404) */
  attrOp(eid: string, aid: string, op: 'up' | 'down' | 'pk' | 'delete'): void;
  /** 관계 도구 켜기(트리 ‘관계’ 묶음 ‘새 관계’ — 400) */
  newRel(): void;
  /** 관계 명령(식별 전환 · 관계 삭제 — 그 관계 패널의 같은 미리보기 · 확인, 411 / 관계선 숨기기 408 · FK 만들기 409) */
  relOp(rid: string, op: RelOp): void;
  /** 지운 항목 패널 열기(트리 ‘지운 항목’ — 512 ~ 514) */
  openTrash(): void;
  /** 지운 항목 묶음 되살리기 · 완전히 지우기(지운 항목 패널의 같은 단추 — 같은 확인 창) */
  trashOp(grp: string, op: 'trestore' | 'tpurge'): void;
}

/**
 * 이름 + 물리명 → 물리명(‘—’ 아님) → 이름 차례로(목업 3366줄). 처음 맞는 단계에서 후보가 둘 이상이면 'many' —
 * 어느 것인지 알 수 없으니 고르지 않는다(TP2406g-02).
 */
export function matchAttr(e: EntitySnap, k: { n: string; p: string }): AttrSnap | 'many' | null {
  const tries: Array<(a: AttrSnap) => boolean> = [(a) => a.phys === k.p && a.name === k.n, (a) => k.p !== '—' && !!k.p && a.phys === k.p, (a) => a.name === k.n];
  for (const f of tries) {
    const c = e.attrs.filter(f);
    if (c.length > 1) return 'many';
    if (c.length === 1) return c[0]!;
  }
  return null;
}
/** 하나로 정해질 때만 그 속성 */
export function findAttr(e: EntitySnap, k: { n: string; p: string }): AttrSnap | null {
  const r = matchAttr(e, k);
  return r === 'many' ? null : r;
}

/**
 * 명령 대상 속성 — 트리 행의 속성 id가 있으면 그것으로(같은 작업본). 그 id가 없을 때 이름으로 다시 찾는 것은
 * 다른 화면에서 이어받은 명령(arrived)이거나 id 없이 온 명령뿐이고, 후보가 하나일 때만 고른다.
 */
function attrOf(e: EntitySnap, d: TreeCmd, arrived: boolean): AttrSnap | 'many' | null {
  const byId = d.aid ? e.attrs.find((y) => y.id === d.aid) : undefined;
  if (byId) return byId;
  if (!d.akey || (d.aid && !arrived)) return null;
  return matchAttr(e, d.akey);
}

export const NOT_HERE = '이 명령은 이 화면에서 실행할 수 없습니다';
const NEW_ENT_HINT = '캔버스에서 엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소';
/** 관계 쪽 명령 — 식별 전환 · 관계 삭제 · M:N 해소는 관계 패널로, 관계선 숨기기 · FK 만들기는 바로 */
export type RelOp = 'ident' | 'delrel' | 'hideline' | 'mkfk' | 'mn';
const REL_CMDS: ReadonlySet<string> = new Set<RelOp>(['ident', 'delrel', 'hideline', 'mkfk', 'mn']);

export function runTreeCmd(d: TreeCmd, x: TreeCmdDeps, o: { arrived?: boolean } = {}): void {
  // 보기 명령 — 엔터티가 필요 없다(편집 판정은 각 함수가 실행 순간에)
  switch (d.cmd) {
    case 'vopen':
      return d.view ? x.setView(d.view) : undefined;
    case 'vnew':
      return x.newView();
    case 'vdup':
      return x.newView(d.view ?? undefined);
    case 'vren':
      return d.view ? x.renameView(d.view) : undefined;
    case 'grid':
      return x.openGrid();
    case 'trashopen':
      return x.openTrash();
    case 'trestore':
    case 'tpurge':
      return d.grp && x.guard() ? x.trashOp(d.grp, d.cmd) : undefined;
    case 'newrel':
      if (!x.guard()) return;
      x.closeGrid();
      return x.newRel();
    case 'newent':
    case 'newtable':
      if (!x.guard()) return;
      x.closeGrid();
      x.setTool('entity');
      return x.toast(NEW_ENT_HINT, 'info');
  }
  if (d.cmd === 'delete' && d.kind === 'view') return d.view ? x.deleteView(d.view) : undefined;
  if (d.rkey || REL_CMDS.has(d.cmd)) {
    const k = d.rkey;
    // 관계 id가 있으면 그것으로만(같은 작업본). 끝점으로 다시 찾는 것은 이어받은 명령 · id 없이 온 명령뿐이고 후보가 하나일 때만(TPG6F09-01)
    const byId = d.rid ? x.items.relations.find((y) => y.id === d.rid) : undefined;
    const cand = !byId && k && (!d.rid || o.arrived) ? x.items.relations.filter((y) => y.from === k.f && y.to === k.t) : [];
    if (cand.length > 1) return x.toast(`${o.arrived ? '작업본에 ' : ''}같은 두 엔터티를 잇는 관계가 둘 이상이라 실행하지 않았습니다 — 트리에서 다시 고르세요`, 'danger');
    const r = byId ?? cand[0];
    if (!r) return x.toast(o.arrived ? '작업본에서 그 관계를 찾지 못해 실행하지 않았습니다' : '그 관계를 찾지 못해 실행하지 않았습니다', 'danger');
    if (!REL_CMDS.has(d.cmd)) return x.toast(NOT_HERE, 'info');
    if (!x.guard()) return;
    // 숨기기는 보기만 바꾼다 — 표 보기는 그대로(목업 3375)
    if (d.cmd !== 'hideline') x.closeGrid();
    return x.relOp(r.id, d.cmd as RelOp);
  }
  const e = d.id ? x.items.entities.find((y) => y.id === d.id) : undefined;
  if (d.id && !e) return x.toast('이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다', 'danger');
  const hit = e && (d.aid || d.akey) ? attrOf(e, d, !!o.arrived) : null;
  const an = d.akey?.n ?? '그';
  if (hit === 'many') return x.toast(`${o.arrived ? '작업본에 ' : ''}‘${an}’ 속성이 둘 이상이라 실행하지 않았습니다 — 트리에서 다시 고르세요`, 'danger');
  const a = hit;
  if ((d.aid || d.akey) && !a) return x.toast(o.arrived ? `작업본에서 ‘${an}’ 속성을 찾지 못해 실행하지 않았습니다` : `‘${an}’ 속성을 찾지 못해 실행하지 않았습니다`, 'danger');
  if (!e) return x.toast(NOT_HERE, 'info');
  const go = () => {
    x.closeGrid();
    x.focusEnt(e.id);
  };
  switch (d.cmd) {
    case 'rename':
      if (!x.guard()) return;
      go();
      return a ? x.renameAttr(e.id, a.id) : x.renameEnt(e.id);
    case 'addattr':
    case 'addcol':
      if (!x.guard()) return;
      go();
      return x.addAttr(e.id);
    case 'delete':
      if (!x.guard()) return;
      go();
      return a ? x.attrOp(e.id, a.id, 'delete') : x.deleteEnt(e.id);
    case 'up':
    case 'down':
    case 'pk':
      if (!a || !x.guard()) return;
      go();
      return x.attrOp(e.id, a.id, d.cmd);
    case 'place':
      return x.placeIn(e.id);
    case 'unplace':
      return x.unplace(e.id);
    case 'refresh':
      if (!x.guard()) return;
      return x.refreshRef(e.id);
    case 'moveto':
      if (!x.guard()) return;
      x.closeGrid();
      return x.moveTo(e.id);
  }
  x.toast(NOT_HERE, 'info');
}
