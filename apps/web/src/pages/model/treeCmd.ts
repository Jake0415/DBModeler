/**
 * 트리 객체 명령 실행기(T-P2-406g · 목업 model.html runTreeCmd 3311 ~ 3358) — 순수: 명령 · 대상 → 화면 함수 호출.
 * 캔버스 · 속성 표와 같은 함수(같은 확인 · 같은 되돌리기)를 부르고, 대상은 실행 순간 이름으로 다시 찾는다(BH-model-416).
 * 관계 쪽 명령(관계선 숨기기 · FK 만들기 · 식별 전환 · 관계 삭제 · 참조 해제)과 영역 옮기기는 406c · 계약 몫 — 이 화면에서는 418 문구.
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
  deleteAttr(eid: string, aid: string): void;
  setView(id: string): void;
  newView(copyOf?: string): void;
  renameView(id: string): void;
  deleteView(id: string): void;
  placeIn(eid: string): void;
  unplace(eid: string): void;
}

/** 이름 + 물리명 → 물리명(‘—’ 아님) → 이름 차례로(목업 3366줄) */
export function findAttr(e: EntitySnap, k: { n: string; p: string }): AttrSnap | null {
  const tries: Array<(a: AttrSnap) => boolean> = [(a) => a.phys === k.p && a.name === k.n, (a) => k.p !== '—' && !!k.p && a.phys === k.p, (a) => a.name === k.n];
  for (const f of tries) {
    const a = e.attrs.find(f);
    if (a) return a;
  }
  return null;
}

export const NOT_HERE = '이 명령은 이 화면에서 실행할 수 없습니다';
const NEW_ENT_HINT = '캔버스에서 엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소';
/** 관계 쪽 명령 — 406c(관계 패널) · 계약(숨긴 선 칸) 몫 */
const REL_CMDS = new Set(['hideline', 'mkfk', 'ident', 'delrel', 'mn']);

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
    const r = k ? x.items.relations.find((y) => y.from === k.f && y.to === k.t) : null;
    if (!r) return x.toast(o.arrived ? '작업본에서 그 관계를 찾지 못해 실행하지 않았습니다' : '그 관계를 찾지 못해 실행하지 않았습니다', 'danger');
    return x.toast(NOT_HERE, 'info');
  }
  const e = d.id ? x.items.entities.find((y) => y.id === d.id) : undefined;
  if (d.id && !e) return x.toast('이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다', 'danger');
  const a = e && d.akey ? findAttr(e, d.akey) : null;
  if (d.akey && !a) return x.toast(o.arrived ? `작업본에서 ‘${d.akey.n}’ 속성을 찾지 못해 실행하지 않았습니다` : `‘${d.akey.n}’ 속성을 찾지 못해 실행하지 않았습니다`, 'danger');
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
      return a ? x.deleteAttr(e.id, a.id) : x.deleteEnt(e.id);
    case 'place':
      return x.placeIn(e.id);
    case 'unplace':
      return x.unplace(e.id);
  }
  x.toast(NOT_HERE, 'info');
}
