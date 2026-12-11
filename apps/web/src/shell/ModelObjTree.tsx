/**
 * 모델 트리 객체 행(T-P2-406g · G6F09) — 지금 연 업무 영역의 보기 · 엔터티 · 속성 · 관계 · 제약 · 지운 항목 · 표준 용어 · 도메인(모델 화면이 publishTree로 올린 것).
 * 목업 app.js drawTree 3030 ~ 3100 · select 3216 · 메뉴 3268 ~ 3400. 행 · 메뉴는 objTreeRows(순수).
 * - 누르기 = 화면에 선택을 건넴(BH-model-387 ~ 389), 두 번 · Enter = 맞춤(가운데로), 오른쪽 클릭 · ⋯ · Shift+F10 = 객체 메뉴.
 * - 엔터티 행은 캔버스로 끌 수 있다(392 ~ 394). 편집 명령: 역할 없음 = 숨김, 지금 못 함 = 흐리게 + 이유(R-17) — 실행 순간 화면이 다시 판정한다.
 *   흐린 항목은 눌러도 메뉴를 닫지 않고(목업 3392) 이유를 토스트로 알린다(D-070 2).
 * - 명령은 먼저 화면에(sendTree) — 받지 않으면 이 탭에 한 번 쓰는 표를 남기고 모델 화면으로(BH-model-417).
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { canUser } from '@neodb/rules';
import { useMeData, useToday } from '../context';
import { meToActor, rulesCtxFor } from '../session/access';
import { josa } from '../pages/system/areaRules';
import { useToast } from './Toast';
import { ariaOf, menuOf as rowMenu, treeRows, type Item, type Row } from './objTreeRows';
import { sendTree, stashTreeCmd, treeDataLive, useTreeBridge, type TreeCmd, type TreeData } from './treeCmdBus';

export const ENT_MIME = 'application/x-neodb-ent';

export function ModelObjTree({ data }: { data: TreeData }) {
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const { onPage } = useTreeBridge();
  const menuOf = (d: TreeData, r: Row) => rowMenu(d, r, { onPage });
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ row: Row; x: number; y: number } | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const ctxEl = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  // 메뉴는 화면 안에 — 오른쪽 · 아래로 넘치면 당기고 위로 연다(목업 app.js 3394)
  useLayoutEffect(() => {
    const el = ctxEl.current;
    if (!el || !menu) return;
    const w = el.offsetWidth,
      h = el.offsetHeight;
    setPos({ x: Math.max(8, Math.min(menu.x, innerWidth - w - 8)), y: menu.y + h > innerHeight - 8 ? Math.max(8, menu.y - h - 4) : menu.y });
  }, [menu]);

  const rows = treeRows(data, open);
  // 캔버스 선택 → 트리 선택 표시(트리에서 고른 속성 · 관계 · 용어 행은 유지 — BH-model-391)
  const pickRow = pick ? rows.find((r) => r.key === pick) : undefined;
  const keepPick = pickRow && (pickRow.kind === 'attr' ? pickRow.e.id === data.selected : pickRow.kind !== 'entity' && pickRow.kind !== 'view' && pickRow.kind !== 'folder');
  // 캔버스 · 표에서 속성을 고르면 그 속성 행(목업 app.js 3431 — ai가 있으면 ‘|a:’ 행), 없으면 엔터티 행(트리에서 고른 그 엔터티 안 행은 유지)
  const attrKey = data.selected && data.selectedAttr ? `a:${data.selectedAttr}` : null;
  const selKey = keepPick ? pick : (attrKey ?? (data.selected ? `e:${data.selected}` : pick?.startsWith('v:') ? pick : null));
  // 속성을 고르면 그 엔터티를 펼친다(목업 3430 autoOpen ‘e:<id>’) — 접기는 사용자가 다시 할 수 있다
  useEffect(() => {
    const id = data.selected;
    if (!id || !data.selectedAttr) return;
    setOpen((s) => (s.has(id) ? s : new Set(s).add(id)));
    setPick(null); // 새 속성 선택이 앞서 트리에서 고른 행보다 나중 — 그 행 표시는 놓는다

  }, [data.selected, data.selectedAttr]);

  useEffect(() => {
    if (!menu) return;
    const close = (ev: Event) => {
      if (!(ev.target as Element).closest?.('#tr-ctx')) setMenu(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const cmdOf = (r: Row, id: string): TreeCmd => ({
    cmd: id,
    area: data.area,
    kind: r.kind,
    id: r.kind === 'entity' || r.kind === 'attr' ? r.e.id : null,
    // 같은 작업본에서는 속성 id로, 다른 작업본(이어받기)에서만 이름 · 물리명으로 다시 찾는다(TP2406g-02)
    aid: r.kind === 'attr' ? r.aid : null,
    akey: r.kind === 'attr' ? { n: r.label, p: r.phys } : null,
    // 관계는 id로(같은 두 엔터티를 잇는 관계가 여럿일 수 있다 — TPG6F09-01). 끝점은 이어받기에서만 다시 찾는 열쇠
    rid: r.kind === 'rel' || r.kind === 'prel' ? (r.rel.id ?? null) : null,
    rkey: r.kind === 'rel' || r.kind === 'prel' ? { f: r.rel.from, t: r.rel.to } : null,
    view: r.kind === 'view' ? r.view : null,
  });
  const run = (r: Row, it: Item, btn?: HTMLElement) => {
    // 흐린 항목 — 메뉴는 그대로 · 그 항목에 초점(목업 app.js 3396 b.focus() — F-785), 이유는 이름 · 툴팁에 + 이유 토스트(D-070 2)
    if (it.why) btn?.focus();
    if (it.why) return toast(it.why, 'info');
    setMenu(null);
    if (it.id === 'fit') return select(r, true);
    if (it.id === 'select' || it.id === 'dict') return select(r, false);
    if (it.id === 'used' && r.kind === 'entity') {
      const e = r.e,
        nm = (id: string) => data.entities.find((x) => x.id === id)?.name ?? id;
      const par = data.rels.filter((x) => x.to === e.id && x.from !== e.id).map((x) => x.from),
        kid = data.rels.filter((x) => x.from === e.id && x.to !== e.id).map((x) => x.to);
      const msg = `‘${e.name}’ — 부모 ${par.length}: ${par.map(nm).join(', ') || '없음'} · 자식 ${kid.length}: ${kid.map(nm).join(', ') || '없음'}`;
      if (!sendTree({ type: 'highlight', area: data.area, ents: [e.id, ...par, ...kid], msg })) toast(msg, 'info');
      return;
    }
    if (it.id === 'hl' && (r.kind === 'term' || r.kind === 'dom')) {
      // 목업 runTreeCmd hl — ‘‘<용어>’을(를) 쓰는 엔터티 n개를 강조했습니다’
      const msg = `‘${r.label}’${josa(r.label, '을/를').slice(r.label.length)} 쓰는 엔터티 ${r.ents.length}개를 강조했습니다`;
      if (!sendTree({ type: 'highlight', area: data.area, ents: r.ents, msg, whole: true })) toast(msg, 'info');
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
    const area = data.area;
    if (r.kind === 'view') sendTree({ type: 'select', area, kind: 'view', id: null, view: r.view, fit });
    else if (r.kind === 'entity') sendTree({ type: 'select', area, kind: 'entity', id: r.e.id, fit });
    else if (r.kind === 'attr') sendTree({ type: 'select', area, kind: 'attr', id: r.e.id, aid: r.aid, fit });
    else if (r.kind === 'rel' || r.kind === 'prel') sendTree({ type: 'select', area, kind: 'rel', id: r.rel.to, rel: r.rel.id ?? null, fit });
    else if (r.kind === 'cons') sendTree({ type: 'select', area, kind: 'cons', id: r.ent, fit });
    else if (r.kind === 'term' || r.kind === 'dom') sendTree({ type: 'select', area, kind: r.kind, id: null, term: r.label });
    else if (r.kind === 'trash') sendTree({ type: 'cmd', cmd: { cmd: 'trashopen', area, kind: 'trash' } });
  };
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const openMenu = (r: Row, x: number, y: number) => {
    if (menuOf(data, r).length) setMenu({ row: r, x, y });
  };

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
      const want = r.kind === 'view' && hot === 'rename' ? 'vren' : (r.kind === 'rel' || r.kind === 'prel') && hot === 'delete' ? 'delrel' : hot;
      const it = menuOf(data, r).find((x) => x.id === want);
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
          'aria-label': ariaOf(r),
          tabIndex: (focus ?? selKey ?? rows[0]!.key) === r.key ? 0 : -1,
          style: { ['--lv' as string]: r.lv },
          onKeyDown: (ev: KeyboardEvent<HTMLDivElement>) => onKey(ev, r, i),
          onContextMenu: (ev: MouseEvent) => (ev.preventDefault(), openMenu(r, ev.clientX, ev.clientY)),
        };
        if (r.kind === 'folder')
          return (
            <div key={r.key} {...common} className={`trow2 k-folder${sel ? ' sel' : ''}`} aria-haspopup="menu">
              <span className="tn1">
                <b>{r.label}</b>
              </span>
              {r.count != null && <span className="tct">{r.count}</span>}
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
            <span className={`tn1${r.kind === 'cons' || r.kind === 'prel' ? ' mono' : ''}`}>{label}</span>
            {r.kind === 'view' && <span className="tct">{r.count}</span>}
            {r.kind === 'entity' && !data.inView.has(r.e.id) && (
              <span className="tct faint" title="지금 보기에 없음">
                —
              </span>
            )}
            {(r.kind === 'rel' || r.kind === 'prel' || r.kind === 'trash') && r.meta && <span className="tmeta">{r.meta}</span>}
            {r.kind === 'cons' && <span className="tmeta">{r.ck}</span>}
            {r.kind === 'term' && <span className="tmeta mono">{r.abbr}</span>}
            {r.kind === 'dom' && <span className="tmeta">엔터티 {r.ents.length}</span>}
            <button type="button" className="tmore" tabIndex={-1} aria-label={`${label} 메뉴`} onClick={(ev) => (ev.stopPropagation(), openMenu(r, ev.clientX, ev.clientY))}>
              ⋯
            </button>
          </div>
        );
      })}
      {menu && (
        <div className="tctx" id="tr-ctx" ref={ctxEl} role="menu" style={{ position: 'fixed', left: pos?.x ?? menu.x, top: pos?.y ?? menu.y }} onKeyDown={(ev) => ev.key === 'Escape' && setMenu(null)}>
          {menuOf(data, menu.row).map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              className={`tctx-i${it.danger ? ' danger' : ''}`}
              data-cmd={it.id}
              aria-disabled={it.why ? true : undefined}
              title={it.why ?? undefined}
              onClick={(ev) => run(menu.row, it, ev.currentTarget)}
            >
              <span>
                {it.label}
                {it.why && <span className="sr-only">, 사용할 수 없음: {it.why}</span>}
              </span>
              {it.key && <kbd>{it.key}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
