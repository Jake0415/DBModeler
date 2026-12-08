/**
 * 모델 트리 객체 행(T-P2-406g) — 지금 연 업무 영역의 보기 · 엔터티 · 속성(모델 화면이 publishTree로 올린 것). 목업 app.js drawTree 3200 · select 3216 · 메뉴 3268 ~ 3380.
 * - 누르기 = 화면에 선택을 건넴(BH-model-387 ~ 389), 두 번 · Enter = 맞춤(가운데로), 오른쪽 클릭 · ⋯ · Shift+F10 = 객체 메뉴.
 * - 엔터티 행은 캔버스로 끌 수 있다(392 ~ 394). 편집 명령: 역할 없음 = 숨김, 지금 못 함 = 흐리게 + 이유(R-17) — 실행 순간 화면이 다시 판정한다.
 * - 명령은 먼저 화면에(sendTree) — 받지 않으면 이 탭에 한 번 쓰는 표를 남기고 모델 화면으로(BH-model-417).
 * - 다른 화면의 트리 객체 행(영역 목록 · 용어 · 도메인)은 트리 모델 API 작업 몫 — 여기서는 모델 화면이 올린 영역만 그린다.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import type { EntitySnap } from '@neodb/model-doc';
import { canUser } from '@neodb/rules';
import { useMeData, useToday } from '../context';
import { meToActor, rulesCtxFor } from '../session/access';
import { useToast } from './Toast';
import { sendTree, stashTreeCmd, treeDataLive, type TreeCmd, type TreeData } from './treeCmdBus';

export const ENT_MIME = 'application/x-neodb-ent';

type Row =
  | { key: string; kind: 'vgrp' | 'egrp'; label: string; lv: number }
  | { key: string; kind: 'view'; view: string; label: string; count: number; lv: number }
  | { key: string; kind: 'entity'; e: EntitySnap; lv: number; open: boolean }
  | { key: string; kind: 'attr'; e: EntitySnap; aid: string; label: string; phys: string; lv: number };

interface Item {
  id: string;
  label: string;
  edit?: boolean;
  danger?: boolean;
  key?: string;
  why?: string | null;
}

export function ModelObjTree({ data }: { data: TreeData }) {
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ row: Row; x: number; y: number } | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const rows: Row[] = [{ key: 'vgrp', kind: 'vgrp', label: '다이어그램 보기', lv: 1 }];
  for (const v of data.views) rows.push({ key: `v:${v.id}`, kind: 'view', view: v.id, label: v.name, count: v.count, lv: 2 });
  rows.push({ key: 'egrp', kind: 'egrp', label: `엔터티 ${data.entities.length}`, lv: 1 });
  for (const e of data.entities) {
    const o = open.has(e.id);
    rows.push({ key: `e:${e.id}`, kind: 'entity', e, lv: 2, open: o });
    if (o) for (const a of e.attrs) rows.push({ key: `a:${a.id}`, kind: 'attr', e, aid: a.id, label: a.name, phys: a.phys, lv: 3 });
  }
  // 캔버스 선택 → 트리 선택 표시(트리에서 고른 속성은 유지 — BH-model-391)
  const selKey = pick && pick.startsWith('a:') && data.selected && rows.some((r) => r.key === pick && r.kind === 'attr' && r.e.id === data.selected) ? pick : data.selected ? `e:${data.selected}` : pick?.startsWith('v:') ? pick : null;

  useEffect(() => {
    if (!menu) return;
    const close = (ev: Event) => {
      if (!(ev.target as Element).closest?.('#tr-ctx')) setMenu(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const editWhy = data.editWhy;
  const ed = (id: string, label: string, o: Partial<Item> = {}): Item | null => (editWhy === 'hidden' ? null : { id, label, edit: true, why: editWhy, ...o });
  const menuOf = (r: Row): Item[] => {
    const L: Array<Item | null> = [];
    if (r.kind === 'entity' || r.kind === 'attr') {
      const ref = r.e.ref ? '다른 영역에서 참조한 객체 — 원본 영역에서만 고칠 수 있습니다' : null;
      L.push({ id: 'fit', label: '맞춤' });
      if (r.kind === 'entity') {
        L.push({ id: 'used', label: '사용처 (관계)' });
        L.push(ed('rename', '이름 바꾸기', { key: 'F2', why: editWhy ?? ref }), ed('addattr', '속성 추가', { why: editWhy ?? ref }), ed('place', '보기에 배치…'), ed('unplace', '보기에서 빼기'), { id: 'grid', label: '표 보기 · 일괄 편집' }, ed('delete', '엔터티 삭제', { key: 'Delete', danger: true }));
      } else L.push(ed('rename', '이름 바꾸기', { key: 'F2', why: editWhy ?? ref }), ed('delete', '속성 삭제', { key: 'Delete', danger: true, why: editWhy ?? ref }));
    } else if (r.kind === 'view') {
      const all = r.view === 'all';
      L.push({ id: 'vopen', label: r.view === data.viewId ? '열기 · 보는 중' : '열기' }, ed('vren', '이름 바꾸기', { key: 'F2', why: all ? '전체 보기는 이름을 바꿀 수 없습니다' : editWhy }), ed('vdup', '복제'), ed('delete', '보기 삭제', { key: 'Delete', danger: true, why: all ? '전체 보기는 지울 수 없습니다' : editWhy }));
    } else if (r.kind === 'vgrp') L.push(ed('vnew', '새 보기'));
    else L.push(ed('newent', '새 엔터티'), { id: 'grid', label: '표 보기 · 일괄 편집' });
    return L.filter((x): x is Item => !!x);
  };

  const cmdOf = (r: Row, id: string): TreeCmd => ({
    cmd: id,
    area: data.area,
    kind: r.kind,
    id: r.kind === 'entity' || r.kind === 'attr' ? r.e.id : null,
    // 같은 작업본에서는 속성 id로, 다른 작업본(이어받기)에서만 이름 · 물리명으로 다시 찾는다(TP2406g-02)
    aid: r.kind === 'attr' ? r.aid : null,
    akey: r.kind === 'attr' ? { n: r.label, p: r.phys } : null,
    view: r.kind === 'view' ? r.view : null,
  });
  const run = (r: Row, it: Item) => {
    setMenu(null);
    if (it.why) return toast(it.why, 'info');
    if (it.id === 'fit') return select(r, true);
    if (it.id === 'used' && r.kind === 'entity') {
      const e = r.e, nm = (id: string) => data.entities.find((x) => x.id === id)?.name ?? id;
      const par = data.rels.filter((x) => x.to === e.id && x.from !== e.id).map((x) => x.from), kid = data.rels.filter((x) => x.from === e.id && x.to !== e.id).map((x) => x.to);
      const msg = `‘${e.name}’ — 부모 ${par.length}: ${par.map(nm).join(', ') || '없음'} · 자식 ${kid.length}: ${kid.map(nm).join(', ') || '없음'}`;
      if (!sendTree({ type: 'highlight', area: data.area, ents: [e.id, ...par, ...kid], msg })) toast(msg, 'info');
      return;
    }
    const d = cmdOf(r, it.id);
    if (sendTree({ type: 'cmd', cmd: d })) return;
    if (it.id === 'vopen' && d.view) return void nav(`/model?area=${encodeURIComponent(d.area)}&view=${encodeURIComponent(d.view)}`);
    stashTreeCmd(d, me.id);
    void nav(`/model?area=${encodeURIComponent(d.area)}${d.id ? `&focus=${encodeURIComponent(d.id)}` : ''}`);
  };
  const select = (r: Row, fit: boolean) => {
    setPick(r.key);
    setFocus(r.key);
    if (r.kind === 'view') sendTree({ type: 'select', area: data.area, kind: 'view', id: null, view: r.view, fit });
    else if (r.kind === 'entity') sendTree({ type: 'select', area: data.area, kind: 'entity', id: r.e.id, fit });
    else if (r.kind === 'attr') sendTree({ type: 'select', area: data.area, kind: 'attr', id: r.e.id, aid: r.aid, fit });
  };
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const openMenu = (r: Row, x: number, y: number) => setMenu({ row: r, x, y });

  const onKey = (ev: KeyboardEvent<HTMLDivElement>, r: Row, i: number) => {
    const k = ev.key;
    const move = (j: number) => {
      const t = rows[Math.max(0, Math.min(rows.length - 1, j))];
      if (!t) return;
      setFocus(t.key);
      box.current?.querySelector<HTMLElement>(`[data-k="${CSS.escape(t.key)}"]`)?.focus();
    };
    if (k === 'ArrowDown') return ev.preventDefault(), move(i + 1);
    if (k === 'ArrowUp') return ev.preventDefault(), move(i - 1);
    if (k === 'ArrowRight' && r.kind === 'entity' && !r.open) return ev.preventDefault(), toggle(r.e.id);
    if (k === 'ArrowLeft' && r.kind === 'entity' && r.open) return ev.preventDefault(), toggle(r.e.id);
    if (k === 'Enter') return ev.preventDefault(), select(r, true);
    if (k === ' ') return ev.preventDefault(), select(r, false);
    if ((k === 'F10' && ev.shiftKey) || k === 'ContextMenu') {
      ev.preventDefault();
      const b = (ev.currentTarget as HTMLElement).getBoundingClientRect();
      return openMenu(r, b.left + 24, b.bottom);
    }
    const hot = k === 'F2' ? 'rename' : k === 'Delete' ? 'delete' : null;
    if (hot) {
      const it = menuOf(r).find((x) => x.id === (r.kind === 'view' && hot === 'rename' ? 'vren' : hot));
      if (it) return ev.preventDefault(), run(r, it);
    }
  };

  // 다른 사용자가 올린 남은 행은 보이지 않는다(로그아웃 뒤 다른 계정 — TP2406g-03)
  if (data.user !== me.id) return null;
  // 세션이 끝난 뒤 남은 행 · 지금 조회 범위(model.view) 밖 영역의 행은 그리지 않는다(TP2406g-R1-01 · 29 R-11)
  if (!treeDataLive()) return null;
  const actor = meToActor(me);
  if (!canUser({ ...rulesCtxFor(actor, today), systemOfArea: (a) => (a === data.area ? data.system : null) }, actor, 'model.view', { area: data.area })) return null;
  return (
    <div className="otree" id="tr-obj" ref={box} role="tree" aria-label={`${data.areaName} 객체`}>
      {rows.map((r, i) => {
        const sel = r.key === selKey;
        const common = {
          'data-k': r.key,
          role: 'treeitem',
          'aria-level': r.lv,
          'aria-selected': sel,
          tabIndex: (focus ?? selKey ?? rows[0]!.key) === r.key ? 0 : -1,
          style: { ['--lv' as string]: r.lv },
          onKeyDown: (ev: KeyboardEvent<HTMLDivElement>) => onKey(ev, r, i),
          onContextMenu: (ev: MouseEvent) => (ev.preventDefault(), openMenu(r, ev.clientX, ev.clientY)),
        };
        if (r.kind === 'vgrp' || r.kind === 'egrp')
          return (
            <div key={r.key} {...common} className={`trow2 k-folder${sel ? ' sel' : ''}`} aria-haspopup="menu">
              <span className="tn1">
                <b>{r.label}</b>
              </span>
            </div>
          );
        const label = r.kind === 'entity' ? r.e.name : r.label;
        return (
          <div
            key={r.key}
            {...common}
            className={`trow2 k-${r.kind}${sel ? ' sel' : ''}`}
            aria-haspopup="menu"
            aria-expanded={r.kind === 'entity' ? r.open : undefined}
            draggable={r.kind === 'entity' || undefined}
            onDragStart={
              r.kind === 'entity'
                ? (ev) => {
                    ev.dataTransfer.setData(ENT_MIME, JSON.stringify({ area: data.area, id: r.e.id }));
                    ev.dataTransfer.setData('text/plain', r.e.name);
                    ev.dataTransfer.effectAllowed = 'copyLink';
                    sendTree({ type: 'drag', on: true });
                  }
                : undefined
            }
            onDragEnd={r.kind === 'entity' ? () => sendTree({ type: 'drag', on: false }) : undefined}
            onClick={() => select(r, false)}
            onDoubleClick={() => select(r, true)}
          >
            {r.kind === 'entity' && (
              <button type="button" className="ttw" tabIndex={-1} aria-label={r.open ? '속성 접기' : '속성 펼치기'} onClick={(ev) => (ev.stopPropagation(), toggle(r.e.id))}>
                {r.open ? '▾' : '▸'}
              </button>
            )}
            <span className="tn1">{label}</span>
            {r.kind === 'view' && <span className="tct">{r.count}</span>}
            {r.kind === 'entity' && !data.inView.has(r.e.id) && <span className="tct faint" title="지금 보기에 없음">—</span>}
            <button type="button" className="tmore" tabIndex={-1} aria-label={`${label} 메뉴`} onClick={(ev) => (ev.stopPropagation(), openMenu(r, ev.clientX, ev.clientY))}>
              ⋯
            </button>
          </div>
        );
      })}
      {menu && (
        <div className="tctx" id="tr-ctx" role="menu" style={{ position: 'fixed', left: menu.x, top: menu.y }} onKeyDown={(ev) => ev.key === 'Escape' && setMenu(null)}>
          {menuOf(menu.row).map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              className={`tctx-i${it.danger ? ' danger' : ''}`}
              data-cmd={it.id}
              aria-disabled={it.why ? true : undefined}
              title={it.why ?? undefined}
              onClick={() => run(menu.row, it)}
            >
              {it.label}
              {it.key && <kbd>{it.key}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
