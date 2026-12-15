/**
 * 모델 트리 객체 행(T-P2-406g · G6F09 · T-P3-706) — 시스템의 업무 영역 › 다이어그램 · 엔터티 · 속성 · 관계 · 제약 · 지운 항목 · 표준 용어 · 도메인.
 * 목업 app.js drawTree 3069 ~ 3500. 행 · 메뉴는 objTreeRows(순수), 자료는 useTreeModel.
 * - 누르기 = 화면에 선택을 건넴(BH-model-387 ~ 389), 두 번 · Enter = 맞춤(가운데로), 오른쪽 클릭 · ⋯ · Shift+F10 = 객체 메뉴.
 *   화면이 받지 않으면(홈 · 다른 영역) 한 번 누르기는 고르기만 하고 안내 한 번, 두 번 · Enter · Space · 메뉴는 모델 화면(용어 · 도메인은 사전)으로 간다.
 * - 엔터티 행은 캔버스로 끌 수 있다(392 ~ 394). 편집 명령: 역할 없음 = 숨김, 지금 못 함 = 흐리게 + 이유(R-17) — 실행 순간 화면이 다시 판정한다.
 *   흐린 항목은 눌러도 메뉴를 닫지 않고(목업 3392) 이유를 토스트로 알린다(D-070 2).
 * - 명령은 먼저 화면에(sendTree) — 받지 않으면 이 탭에 한 번 쓰는 표를 남기고 모델 화면으로(BH-model-417).
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useMeData, useToday } from '../context';
import { josa } from '../pages/system/areaRules';
import { useToast } from './Toast';
import { Icon, type IconName } from './icons';
import { areaMenu, ariaOf, attrStat, entBad, entStat, markParts, menuOf as rowMenu, noPhys, type HereRef, type Item, type Row, type TreeNode } from './objTreeRows';
import { sendTree, stashTreeCmd, type TreeCmd, type TreeData } from './treeCmdBus';

export const ENT_MIME = 'application/x-neodb-ent';
const HINT_KEY = 'neodb-tree-hint';
/** 이 탭에서 처음이면 true */
function firstHint(): boolean {
  try {
    if (sessionStorage.getItem(HINT_KEY)) return false;
    sessionStorage.setItem(HINT_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

const FICON: Record<string, IconName> = { vgrp: 'flow', egrp: 'table', fgrp: 'ext', rgrp: 'link', bgrp: 'layers', prgrp: 'link', cgrp: 'shield', igrp: 'list', xgrp: 'history', sgrp: 'term', tgrp: 'term', dgrp: 'tag' };
const KICON: Partial<Record<Row['kind'], IconName>> = { area: 'area', view: 'flow', entity: 'table', rel: 'link', prel: 'link', cons: 'shield', ix: 'list', trash: 'history', term: 'term', dom: 'tag' };
/** 묶음 설명(목업 FHELP) */
const FHELP: Record<string, string> = {
  vgrp: '같은 영역의 테이블을 목적별로 나눠 그린 ERD 그림',
  egrp: '데이터를 담는 표(테이블). 펼치면 컬럼(칸)이 보입니다',
  fgrp: '다른 업무 영역의 테이블을 조회 전용으로 가져와 관계만 맺은 것',
  rgrp: '두 테이블이 어떻게 이어지는지(예: 부서 → 사원 소속된다)',
  bgrp: '하나의 테이블을 종류별로 나눈 구조(예: 정규직 · 계약직)',
  prgrp: '관계마다 FK(다른 테이블을 가리키는 키)가 만들어졌는지',
  cgrp: 'PK(기본키) · FK(참조키) · UK(중복 금지) 규칙',
  igrp: '검색을 빠르게 하는 색인',
  xgrp: '지운 엔터티 · 속성 · 관계 · 메모 — 이 버전을 확정할 때까지 보관합니다. 되살리면 같은 id로 돌아옵니다',
  sgrp: '이 영역이 쓰는 표준 사전의 용어와 데이터 형식(도메인)',
  tgrp: '표준 사전에 등록된 이름과 영문 약어',
  dgrp: '데이터 형식 묶음(예: 금액N18 = 숫자 18자리)',
};
const REL_KIND: Record<string, string> = { nonid: '1:N 비식별', id: '1:N 식별', one: '1:1', mn: 'M:N' };
const E = encodeURIComponent;
/**
 * 이동 주소에 덧붙일 지금 고른 기준(F-1194 — 목업 app.js 3420 ‘sn’). 지금 화면(모델 · DDL · 산출물)이 그 영역을 보고 있을 때만.
 * 사본(snap)은 세 화면 모두, 이전 확정본(ver) · 작업본(src=work)은 그 둘을 읽는 DDL에서 DDL로 갈 때만
 */
export function basisQuery(loc: { pathname: string; search: string }, areaId: string, to: 'model' | 'ddl' | 'outputs'): string {
  if (!['/model', '/ddl', '/outputs'].includes(loc.pathname)) return '';
  const q = new URLSearchParams(loc.search);
  if (q.get('area') !== areaId) return '';
  const keep = to === 'ddl' && loc.pathname === '/ddl' ? ['snap', 'ver', 'src'] : ['snap'];
  return keep.map((k) => (q.get(k) ? `&${k}=${E(q.get(k)!)}` : '')).join('');
}
const areaSig = (n: TreeNode) => `${n.area.id}/${n.area.version.ver}/${n.area.version.state}`;
const entOf = (r: Row): string | null => (r.kind === 'entity' || r.kind === 'attr' ? r.e.id : r.kind === 'rel' || r.kind === 'prel' ? r.rel.to : r.kind === 'cons' || r.kind === 'ix' ? r.ent : null);
const isFk = (d: TreeData, r: Extract<Row, { kind: 'attr' }>) => d.rels.some((x) => x.to === r.e.id && x.fkAttrs?.includes(r.aid));

export interface ObjTreeProps {
  nodes: readonly TreeNode[];
  /** 지금 영역 · 화면의 선택(캔버스 · DDL 강조) · 논리/물리/통합 */
  cur: string | null;
  screen: Pick<TreeData, 'area' | 'selected' | 'selectedAttr'> | null;
  mode: 'L' | 'P' | 'A';
  onPage: boolean;
  q: string;
  sysName: string;
  loading: ReadonlySet<string>;
  failed: ReadonlySet<string>;
  onToggle(n: TreeNode, v?: boolean): void;
  onFold(n: TreeNode, open: boolean): void;
  onOpenAll(ns: TreeNode[]): void;
}

export function ModelObjTree(p: ObjTreeProps) {
  const { nodes, screen: data, q } = p;
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const onPageOf = (n: TreeNode) => p.onPage && n.area.id === data?.area;
  // 모델 화면이 연 영역(참조를 넣을 곳) — 다른 영역 엔터티 메뉴 ‘지금 영역(<영역>)에 참조 추가’(BH-model-415)
  const curData = p.onPage && data ? nodes.find((n) => n.area.id === data.area && n.row.kind === 'area')?.data ?? null : null;
  const here: HereRef | null = curData
    ? { area: curData.area, name: curData.areaName, editWhy: curData.editWhy, refs: curData.entities.flatMap((e) => (e.ref ? [{ area: e.ref.area, id: e.ref.id }] : [])) }
    : null;
  const menuOf = (n: TreeNode): Item[] =>
    n.row.kind === 'area' ? areaMenu(n.row.area, { me, today, sysName: p.sysName }) : n.data ? rowMenu(n.data, n.row, {
          onPage: onPageOf(n),
          here: here && n.area.id !== here.area ? here : null,
          // 원본에 확정본이 있나(지금 판이 확정본이거나 기준 확정본이 있다) — 없으면 ‘참조 추가’ 흐리게(TP5105-07)
          srcConfirmed: n.area.version.state === 'confirmed' || n.area.version.baseVer !== null,
        }) : [];
  const [focus, setFocus] = useState<string | null>(null);
  const [menuAt, setMenu] = useState<{ node: TreeNode; x: number; y: number } | null>(null);
  // 메뉴를 연 행이 사라졌거나 같은 열쇠가 다른 영역 · 버전의 행이 되면 닫는다
  const menuNow = menuAt ? nodes.find((n) => n.id === menuAt.node.id) : undefined;
  const menuOk = !!menuNow && areaSig(menuNow) === areaSig(menuAt!.node);
  const menu = menuOk ? menuAt : null;
  useEffect(() => {
    if (menuAt && !menuOk) setMenu(null);
  }, [menuAt, menuOk]);
  const [pick, setPick] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const ctxEl = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const rowEl = (id: string) => box.current?.querySelector<HTMLElement>(`[data-k="${CSS.escape(id)}"]`) ?? null;
  const focusRow = (id: string) => {
    setFocus(id);
    rowEl(id)?.focus();
  };
  // 메뉴는 화면 안에 — 오른쪽 · 아래로 넘치면 당기고 위로 연다(목업 app.js 3394). 열면 첫 사용 가능 항목에 초점
  useLayoutEffect(() => {
    const el = ctxEl.current;
    if (!el || !menu) return;
    const w = el.offsetWidth,
      h = el.offsetHeight;
    setPos({ x: Math.max(8, Math.min(menu.x, innerWidth - w - 8)), y: menu.y + h > innerHeight - 8 ? Math.max(8, menu.y - h - 4) : menu.y });
    (el.querySelector<HTMLElement>('.tctx-i:not([aria-disabled])') ?? el.querySelector<HTMLElement>('.tctx-i'))?.focus();
  }, [menu]);

  // 캔버스 선택 → 트리 선택 표시(트리에서 고른 그 엔터티 안 속성 · 관계 · 용어 행은 유지 — BH-model-391)
  const pickNode = pick ? nodes.find((n) => n.id === pick) : undefined;
  const pk = pickNode?.row.kind;
  const keepPick = !!pickNode && (pickNode.area.id !== data?.area || (pickNode.row.kind === 'attr' ? pickNode.row.e.id === data.selected : pk !== 'entity' && pk !== 'view' && pk !== 'folder' && pk !== 'area'));
  const pre = data && data.area !== p.cur ? `${data.area}|` : '';
  // 캔버스 · 표에서 속성을 고르면 그 속성 행(목업 app.js 3431 — ai가 있으면 ‘|a:’ 행), 없으면 엔터티 행
  const attrKey = data?.selected && data.selectedAttr ? `${pre}a:${data.selectedAttr}` : null;
  const selKey = keepPick ? pick : (attrKey ?? (data?.selected ? `${pre}e:${data.selected}` : pk === 'view' || (!p.onPage && pk) ? pick : null));
  useEffect(() => {
    // 새 속성 선택이 앞서 트리에서 고른 행보다 나중 — 그 행 표시는 놓는다
    if (data?.selected && data.selectedAttr) setPick(null);
  }, [data?.selected, data?.selectedAttr]);
  // 고른 행이 보이게 스크롤(초점은 옮기지 않는다 — 목업 3489, BH-_shell-104)
  const canvasSel = data?.selected ? (attrKey ?? `${pre}e:${data.selected}`) : null;
  const selShown = !!canvasSel && nodes.some((n) => n.id === canvasSel);
  useEffect(() => {
    if (!canvasSel || !selShown) return;
    const el = rowEl(canvasSel), full = document.getElementById('tr-full');
    if (!el || !full) return;
    const a = full.getBoundingClientRect(), b = el.getBoundingClientRect();
    const head = document.getElementById('tr-head')?.getBoundingClientRect().bottom ?? a.top;
    if (b.top < head || b.bottom > a.bottom) el.scrollIntoView?.({ block: 'center' });
  }, [canvasSel, selShown]);

  const closeMenu = (back: boolean) => {
    const id = menu?.node.id;
    setMenu(null);
    setPos(null);
    if (back && id) rowEl(id)?.focus();
  };
  useEffect(() => {
    if (!menu) return;
    const out = (ev: Event) => {
      if (!(ev.target as Element).closest?.('#tr-ctx, .tmore')) closeMenu(false);
    };
    const keep = () => closeMenu(!!ctxEl.current?.contains(document.activeElement));
    const full = document.getElementById('tr-full');
    // 메뉴를 열기 직전의 스크롤(가려진 행을 오른쪽 클릭)은 다음 프레임에 늦게 알려 온다 — 연 뒤에 실제로 움직였을 때만 닫는다
    const top = full?.scrollTop;
    const onScroll = () => full?.scrollTop !== top && keep();
    document.addEventListener('mousedown', out);
    window.addEventListener('resize', keep);
    full?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('mousedown', out);
      window.removeEventListener('resize', keep);
      full?.removeEventListener('scroll', onScroll);
    };
  }, [menu]);

  const cmdOf = (n: TreeNode, id: string): TreeCmd => {
    const r = n.row;
    return {
      cmd: id,
      area: n.area.id,
      kind: r.kind,
      id: r.kind === 'entity' || r.kind === 'attr' ? r.e.id : null,
      // 같은 작업본에서는 속성 id로, 다른 작업본(이어받기)에서만 이름 · 물리명으로 다시 찾는다(TP2406g-02)
      aid: r.kind === 'attr' ? r.aid : null,
      akey: r.kind === 'attr' ? { n: r.label, p: r.phys } : null,
      // 관계는 id로(같은 두 엔터티를 잇는 관계가 여럿일 수 있다 — TPG6F09-01). 끝점은 이어받기에서만 다시 찾는 열쇠
      rid: r.kind === 'rel' || r.kind === 'prel' ? (r.rel.id ?? null) : null,
      rkey: r.kind === 'rel' || r.kind === 'prel' ? { f: r.rel.from, t: r.rel.to } : null,
      view: r.kind === 'view' ? r.view : null,
      ...(r.kind === 'trash' ? { grp: r.grp } : {}),
    };
  };
  /** 메뉴의 이동 항목 — 갈 주소(없으면 편집 · 선택 명령) */
  const navOf = (n: TreeNode, c: string): string | null => {
    const a = E(n.area.id), r = n.row, ent = entOf(r);
    switch (c) {
      case 'open':
        return `/model?area=${a}${basisQuery(loc, n.area.id, 'model')}`;
      case 'std':
        return `/standardize?area=${a}&f=todo`;
      case 'ddl':
        return `/ddl?area=${a}${basisQuery(loc, n.area.id, 'ddl')}${ent ? `&focus=${E(ent)}` : ''}`;
      case 'outputs':
        return `/outputs?area=${a}${basisQuery(loc, n.area.id, 'outputs')}`;
      case 'hist':
        return '/approvals';
      case 'areaedit':
        return `/system?system=${E(n.area.systemCode)}&area=${a}&act=edit`;
      case 'dictopen':
        return '/dictionary';
      case 'cand':
        return '/candidates';
      case 'dreq':
        return r.kind === 'term' ? `/dictionary?q=${E(r.label)}` : null;
      case 'src':
        return r.kind === 'entity' && r.e.ref ? `/model?area=${E(r.e.ref.area)}&focus=${E(r.e.ref.id)}` : null;
      default:
        return null;
    }
  };
  const runHl = (n: TreeNode) => {
    const r = n.row;
    if (r.kind !== 'term' && r.kind !== 'dom') return;
    // 목업 runTreeCmd hl — ‘‘<용어>’을(를) 쓰는 엔터티 n개를 강조했습니다’
    const msg = `‘${r.label}’${josa(r.label, '을/를').slice(r.label.length)} 쓰는 엔터티 ${r.ents.length}개를 강조했습니다`;
    if (sendTree({ type: 'highlight', area: n.area.id, ents: r.ents, msg, whole: true })) return;
    if (r.ents[0]) void nav(`/model?area=${E(n.area.id)}&focus=${E(r.ents[0])}&tree=1`);
  };
  const run = (n: TreeNode, it: Item, btn?: HTMLElement) => {
    // 흐린 항목 — 메뉴는 그대로 · 그 항목에 초점(목업 app.js 3396 b.focus() — F-785), 이유는 이름 · 툴팁에 + 이유 토스트(D-070 2)
    if (it.why) btn?.focus();
    if (it.why) return toast(it.why, 'info');
    if (menu) closeMenu(true);
    if (it.mock) return toast(it.mock, 'info');
    const r = n.row, d = n.data;
    if (it.id === 'expand' || it.id === 'collapse') return p.onFold(n, it.id === 'expand');
    if (it.id === 'fit') return select(n, true, true);
    if (it.id === 'select') return select(n, false, true);
    if (it.id === 'hl') return runHl(n);
    if (it.id === 'dict') {
      const term = r.kind === 'term' || r.kind === 'dom' || r.kind === 'attr' ? r.label : '';
      if (r.kind !== 'attr') setPick(n.id);
      // 모델 화면의 사전 탭에서 — 받지 않으면 사전 화면
      if (!sendTree({ type: 'select', area: n.area.id, kind: 'term', id: null, term })) void nav(`/dictionary?q=${E(term)}`);
      return;
    }
    if (it.id === 'used' && r.kind === 'entity' && d) {
      const e = r.e,
        nm = (id: string) => d.entities.find((x) => x.id === id)?.name ?? id;
      const par = d.rels.filter((x) => x.to === e.id && x.from !== e.id).map((x) => x.from),
        kid = d.rels.filter((x) => x.from === e.id && x.to !== e.id).map((x) => x.to);
      const msg = `‘${e.name}’ — 부모 ${par.length}: ${par.map(nm).join(', ') || '없음'} · 자식 ${kid.length}: ${kid.map(nm).join(', ') || '없음'}`;
      if (!sendTree({ type: 'highlight', area: n.area.id, ents: [e.id, ...par, ...kid], msg })) toast(msg, 'info');
      return;
    }
    const to = navOf(n, it.id);
    if (to) return void nav(to);
    const c = cmdOf(n, it.id);
    if (sendTree({ type: 'cmd', cmd: c })) return;
    if (it.id === 'vopen' && c.view) return void nav(`/model?area=${E(c.area)}&view=${E(c.view)}`);
    stashTreeCmd(c, me.id);
    void nav(`/model?area=${E(c.area)}${c.id ? `&focus=${E(c.id)}` : ''}`);
  };
  /** 행을 고른다 — fit = 두 번 클릭 · Enter(가운데로), explicit = 화면을 떠나도 되는 열기(두 번 클릭 · 키보드 · 메뉴) */
  const select = (n: TreeNode, fit: boolean, explicit = fit) => {
    const r = n.row;
    if (r.kind === 'folder' || r.kind === 'area') return p.onToggle(n);
    setPick(n.id);
    setFocus(n.id);
    const area = n.area.id, a = E(area);
    let to: string;
    let done: boolean;
    if (r.kind === 'view') {
      done = sendTree({ type: 'select', area, kind: 'view', id: null, view: r.view, fit });
      to = `/model?area=${a}&view=${E(r.view)}&tree=1`;
    } else if (r.kind === 'entity') {
      done = sendTree({ type: 'select', area, kind: 'entity', id: r.e.id, fit });
      to = `/model?area=${a}&focus=${E(r.e.id)}&tree=1`;
    } else if (r.kind === 'attr') {
      done = sendTree({ type: 'select', area, kind: 'attr', id: r.e.id, aid: r.aid, fit });
      to = `/model?area=${a}&focus=${E(r.e.id)}&attr=${r.e.attrs.findIndex((x) => x.id === r.aid)}&tree=1`;
    } else if (r.kind === 'rel' || r.kind === 'prel') {
      done = sendTree({ type: 'select', area, kind: 'rel', id: r.rel.to, rel: r.rel.id ?? null, fit });
      to = `/model?area=${a}&focus=${E(r.rel.to)}&tree=1`;
    } else if (r.kind === 'cons' || r.kind === 'ix') {
      done = sendTree({ type: 'select', area, kind: 'cons', id: r.ent, fit });
      to = `/model?area=${a}&focus=${E(r.ent)}&tree=1`;
    } else if (r.kind === 'trash') {
      const c: TreeCmd = { cmd: 'trashopen', area, kind: 'trash' };
      done = sendTree({ type: 'cmd', cmd: c });
      if (!done && explicit) stashTreeCmd(c, me.id);
      to = `/model?area=${a}&tree=1`;
    } else {
      done = sendTree({ type: 'select', area, kind: r.kind, id: null, term: r.label });
      to = `/dictionary?q=${E(r.label)}`;
    }
    if (done) return;
    if (explicit) return void nav(to);
    // 한 번 누르기는 고르기만 — 이 탭에서 처음이면 여는 법을 알린다(목업 3282)
    if (firstHint()) toast(`두 번 누르거나 Enter를 누르면 ${r.kind === 'term' || r.kind === 'dom' ? '사전' : '모델 화면'}에서 엽니다`, 'info');
  };
  const dbl = (n: TreeNode) => {
    const k = n.row.kind;
    if (k === 'folder' || k === 'area') return;
    if (k === 'term' || k === 'dom') return runHl(n);
    select(n, true, true);
  };
  const openMenu = (n: TreeNode, x: number, y: number) => {
    if (menuOf(n).length) setMenu({ node: n, x, y });
  };

  const onKey = (ev: KeyboardEvent<HTMLDivElement>, n: TreeNode, i: number) => {
    const k = ev.key;
    const plain = !ev.ctrlKey && !ev.metaKey && !ev.altKey;
    // 트리가 쓰는 키는 여기서 멈춘다 — 화면의 단축키(Enter = 속성 추가 · Delete · 한 글자)가 받지 않게(목업 3303)
    if (plain && k !== 'Tab' && k !== 'Escape') ev.stopPropagation();
    if (!plain) return;
    const move = (j: number) => {
      ev.preventDefault();
      const t = nodes[Math.max(0, Math.min(nodes.length - 1, j))];
      if (t) focusRow(t.id);
    };
    if (k === 'ArrowDown') return move(i + 1);
    if (k === 'ArrowUp') return move(i - 1);
    if (k === 'Home') return move(0);
    if (k === 'End') return move(nodes.length - 1);
    if (k === 'ArrowRight') {
      if (n.open) return move(i + 1);
      ev.preventDefault();
      if (n.open === false) p.onToggle(n, true);
      return;
    }
    if (k === 'ArrowLeft') {
      ev.preventDefault();
      if (n.open) p.onToggle(n, false);
      else if (n.parent) focusRow(n.parent);
      return;
    }
    if (k === '*') return ev.preventDefault(), p.onOpenAll(nodes.filter((x) => x.parent === n.parent && x.open === false));
    if (k === 'Enter') return ev.preventDefault(), select(n, n.row.kind !== 'term' && n.row.kind !== 'dom', true);
    if (k === ' ') return ev.preventDefault(), select(n, false, true);
    if ((k === 'F10' && ev.shiftKey) || k === 'ContextMenu') {
      ev.preventDefault();
      const b = ev.currentTarget.getBoundingClientRect();
      return openMenu(n, b.left + 24, b.bottom + 2);
    }
    if (k === 'F2' || k === 'Delete') {
      ev.preventDefault();
      const ids = k === 'F2' ? ['rename', 'vren'] : ['delete', 'delrel'];
      const it = menuOf(n).find((x) => ids.includes(x.id));
      if (it) return run(n, it);
      return toast(k === 'F2' ? '이 항목은 이름을 바꿀 수 없습니다' : '이 항목은 트리에서 지울 수 없습니다', 'info');
    }
    // 글자 키 — 그 글자로 시작하는 다음 행
    if (k.length === 1 && /\S/.test(k)) {
      const ch = k.toUpperCase();
      const els = [...(box.current?.querySelectorAll<HTMLElement>('[role=treeitem]') ?? [])];
      const order = [...els.slice(i + 1), ...els.slice(0, i + 1)];
      const t = order.find((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().toUpperCase().startsWith(ch));
      if (t) return ev.preventDefault(), focusRow(t.dataset.k!);
    }
  };
  const onMenuKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    const its = [...ev.currentTarget.querySelectorAll<HTMLElement>('.tctx-i')];
    const i = its.indexOf(document.activeElement as HTMLElement);
    const k = ev.key;
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End') {
      ev.preventDefault();
      return its[k === 'Home' ? 0 : k === 'End' ? its.length - 1 : (i + (k === 'ArrowDown' ? 1 : -1) + its.length) % its.length]?.focus();
    }
    if (k === 'Escape' || k === 'Tab' || k === 'ArrowLeft') return ev.preventDefault(), closeMenu(true);
    if (k.length === 1 && /\S/.test(k)) [...its.slice(i + 1), ...its.slice(0, i + 1)].find((x) => x.textContent?.trim().startsWith(k))?.focus();
  };

  const mark = (s: string): ReactNode => {
    const [a, m, b] = markParts(s, q);
    return m ? (
      <>
        {a}
        <mark>{m}</mark>
        {b}
      </>
    ) : (
      s
    );
  };
  const focusId = focus && nodes.some((n) => n.id === focus) ? focus : selKey && nodes.some((n) => n.id === selKey) ? selKey : (nodes[0]?.id ?? null);
  if (!nodes.length) return q.trim() && p.loading.size === 0 ? <div className="tempty">맞는 객체가 없습니다</div> : null;
  const curName = nodes.find((n) => n.row.kind === 'area' && n.area.id === p.cur)?.area.name ?? '';
  return (
    <>
      <div className="otree" id="tr-obj" ref={box} role="tree" aria-label={`모델 트리 · ${curName} · ${p.mode === 'P' ? '물리' : p.mode === 'A' ? '통합' : '논리'}`}>
        {nodes.map((n, i) => {
          const r = n.row;
          const sel = n.id === selKey;
          const P = n.data?.mode === 'P';
          const isCur = r.kind === 'area' && n.area.id === p.cur;
          const view = body(n, P, mark);
          const gray = r.kind === 'entity' && n.data && onPageOf(n) && !n.data.inView.has(r.e.id);
          return (
            <Frag key={n.id}>
              {r.kind === 'entity' && r.grp && (
                <div className="tgrp" role="none" style={{ ['--lv' as string]: n.lv }} title={r.grp.title}>
                  {r.grp.label}
                  <span>{r.grp.n}</span>
                </div>
              )}
              <div
                data-k={n.id}
                role="treeitem"
                aria-haspopup="menu"
                aria-level={n.lv}
                aria-posinset={n.pos}
                aria-setsize={n.size}
                aria-selected={r.kind === 'folder' || r.kind === 'area' ? undefined : sel}
                aria-expanded={n.open ?? undefined}
                aria-current={isCur ? 'true' : undefined}
                aria-label={`${ariaOf(r) ?? ''}${isCur ? ', 지금 영역' : ''}${gray ? ', 이 보기에 없음' : ''}` || undefined}
                title={view.title || undefined}
                tabIndex={n.id === focusId ? 0 : -1}
                className={`trow2 k-${r.kind}${sel ? ' sel' : ''}${gray ? ' gray' : ''}${isCur ? ' tcur' : ''}`}
                style={{ ['--lv' as string]: n.lv }}
                onFocus={(ev) => ev.target === ev.currentTarget && setFocus(n.id)}
                onKeyDown={(ev) => onKey(ev, n, i)}
                onContextMenu={(ev: MouseEvent) => (ev.preventDefault(), setFocus(n.id), openMenu(n, ev.clientX, ev.clientY))}
                onClick={() => (focusRow(n.id), select(n, false))}
                onDoubleClick={() => dbl(n)}
                draggable={r.kind === 'entity' || undefined}
                onDragStart={
                  r.kind === 'entity'
                    ? (ev) => {
                        ev.dataTransfer.setData(ENT_MIME, JSON.stringify({ area: n.area.id, id: r.e.id }));
                        ev.dataTransfer.setData('text/plain', r.e.name);
                        ev.dataTransfer.effectAllowed = 'copyLink';
                        sendTree({ type: 'drag', on: true });
                      }
                    : undefined
                }
                onDragEnd={r.kind === 'entity' ? () => sendTree({ type: 'drag', on: false }) : undefined}
              >
                {n.open === null ? (
                  <span className="ttw" aria-hidden="true" />
                ) : (
                  <button
                    type="button"
                    className="ttw"
                    tabIndex={-1}
                    aria-hidden="true"
                    aria-label={r.kind === 'entity' ? (n.open ? '속성 접기' : '속성 펼치기') : n.open ? '접기' : '펼치기'}
                    onClick={(ev) => (ev.stopPropagation(), setFocus(n.id), p.onToggle(n))}
                  >
                    <Icon name={n.open ? 'down' : 'right'} size={12} />
                  </button>
                )}
                {view.icon && (
                  <span className={`tico${view.tone ? ` ti-${view.tone}` : ''}`} aria-hidden="true">
                    <Icon name={view.icon} size={14} />
                  </span>
                )}
                {view.body}
                <button
                  type="button"
                  className="tmore"
                  tabIndex={-1}
                  aria-hidden="true"
                  aria-label={`${view.name} 메뉴`}
                  title="메뉴 (Shift+F10)"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (menu?.node.id === n.id) return closeMenu(false);
                    const b = ev.currentTarget.getBoundingClientRect();
                    focusRow(n.id);
                    openMenu(n, b.left, b.bottom + 2);
                  }}
                >
                  <Icon name="more" size={14} />
                </button>
              </div>
              {r.kind === 'area' && n.open && !n.data && (p.loading.has(n.area.id) || p.failed.has(n.area.id)) && (
                <div className="tempty" role="none" aria-busy={p.loading.has(n.area.id) || undefined}>
                  {p.loading.has(n.area.id) ? '불러오는 중' : '모델을 불러오지 못했습니다'}
                </div>
              )}
            </Frag>
          );
        })}
      </div>
      {menu && (
        <div
          className="tctx"
          id="tr-ctx"
          ref={ctxEl}
          role="menu"
          aria-label={`${nameOf(menu.node.row)} 메뉴`}
          style={{ position: 'fixed', left: pos?.x ?? menu.x, top: pos?.y ?? menu.y }}
          onKeyDown={onMenuKey}
        >
          <div className="tctx-h" aria-hidden="true">
            {nameOf(menu.node.row)}
          </div>
          {menuOf(nodes.find((x) => x.id === menu.node.id) ?? menu.node).map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`tctx-i${it.danger ? ' danger' : ''}`}
              data-cmd={it.id}
              aria-disabled={it.why ? true : undefined}
              title={it.why ?? it.mock ?? undefined}
              onClick={(ev) => run(nodes.find((x) => x.id === menu.node.id) ?? menu.node, it, ev.currentTarget)}
            >
              <span>
                {it.label}
                {it.why && <span className="sr-only">, 사용할 수 없음: {it.why}</span>}
              </span>
              {it.why ? <Icon name="lock" size={12} /> : it.mock ? <span className="tctx-m">목업</span> : null}
              {it.key && <kbd>{it.key}</kbd>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

const Frag = ({ children }: { children: ReactNode }) => <>{children}</>;
const nameOf = (r: Row): string => (r.kind === 'entity' ? r.e.name : r.kind === 'area' ? r.area.name : r.label);

/** 행의 아이콘 · 글 · 툴팁(목업 build의 html) */
function body(n: TreeNode, P: boolean, mark: (s: string) => ReactNode): { icon: IconName | null; tone?: string; name: string; title?: string; body: ReactNode } {
  const r = n.row;
  const name = nameOf(r);
  const icon = r.kind === 'folder' ? (FICON[r.key] ?? null) : (KICON[r.kind] ?? null);
  switch (r.kind) {
    case 'area': {
      const v = r.area.version, count = n.data ? n.data.entities.filter((e) => !e.ref).length : r.area.tables;
      return {
        icon,
        tone: 'db',
        name,
        title: r.area.description ? `${name} — ${r.area.description} · 엔터티 ${count}` : undefined,
        body: (
          <>
            <span className="tn1">
              <b>{mark(name)}</b>
            </span>
            {v.state === 'review' ? <span className="tbadge">검토</span> : v.state === 'confirmed' ? <span className="tbadge">확정</span> : v.ver > 0 && <span className="tver" title={`작업 중 v${v.ver}`}>{`v${v.ver}`}</span>}
          </>
        ),
      };
    }
    case 'folder':
      return {
        icon,
        name,
        title: FHELP[r.key],
        body: (
          <>
            <span className="tn1">{r.label}</span>
            {r.count != null && <span className="tct">{r.count}</span>}
            {r.warn && <span className="twarn" aria-hidden="true" />}
          </>
        ),
      };
    case 'view':
      return {
        icon,
        name,
        body: (
          <>
            <span className="tn1">{r.label}</span>
            <span className="tct">{r.count}</span>
            {n.data?.viewId === r.view && <span className="tmeta">보는 중</span>}
          </>
        ),
      };
    case 'entity': {
      // 서브타입 묶음 행(BH-_shell-089 — 목업 app.js 3125): 이름 + ‘<종류> · <하위 수>’, 툴팁 = 하위 이름
      if (r.sub)
        return {
          icon,
          tone: entStat(r.e),
          name,
          title: r.sub.kids,
          body: (
            <>
              <span className="tn1">{mark(r.e.name)}</span>
              <span className="tmeta">
                {r.sub.kind} · {r.sub.n}
              </span>
            </>
          ),
        };
      const e = r.e, bad = entBad(e), ph = noPhys(e.phys) ? '물리명 없음' : e.phys;
      return {
        icon,
        tone: entStat(e),
        name,
        title: P ? e.name : ph,
        body: P ? (
          <>
            <span className="tn1 mono">{mark(noPhys(e.phys) ? `${e.name} (물리명 없음)` : e.phys)}</span>
            <span className="tmeta">{mark(e.name)}</span>
          </>
        ) : (
          <>
            <span className="tn1">{mark(e.name)}</span>
            {!e.ref && bad > 0 && (
              <span className="tct tbad" title={`미준수 ${bad}`}>
                {bad}
              </span>
            )}
            {e.ref ? <span className="tmeta">{e.ref.ver ? `참조 v${e.ref.ver}` : '참조'}</span> : ph !== e.name && <span className="tmeta mono">{mark(ph)}</span>}
          </>
        ),
      };
    }
    case 'attr': {
      const a = r.e.attrs.find((x) => x.id === r.aid);
      const fk = !!n.data && isFk(n.data, r);
      const st = a ? attrStat(a) : '';
      const keys = [a?.pk && 'PK', fk && 'FK'].filter(Boolean).join(' · ');
      const type = a?.type ? `${a.type}${a.len != null ? `(${a.len}${a.scale ? `,${a.scale}` : ''})` : ''}` : '';
      return {
        icon: a?.pk ? 'key' : fk ? 'link' : 'col',
        tone: a?.pk ? 'pk' : fk ? 'fk' : undefined,
        name,
        title: P ? r.label : [noPhys(r.phys) ? '' : r.phys, type].filter(Boolean).join(' · '),
        body: P ? (
          <>
            <span className={`tn1${noPhys(r.phys) ? '' : ' mono'}`}>{mark(noPhys(r.phys) ? r.label : r.phys)}</span>
            <span className={`tmeta${noPhys(r.phys) ? ' ts-miss' : ''}`}>{noPhys(r.phys) ? '물리명 없음' : [type, keys].filter(Boolean).join(' · ')}</span>
          </>
        ) : (
          <>
            <span className="tn1">{mark(r.label)}</span>
            {n.data?.mode === 'A' && <span className={`tmeta mono${noPhys(r.phys) ? ' ts-miss' : ''}`}>{noPhys(r.phys) ? '미매핑' : mark(r.phys)}</span>}
            {(keys || st) && (
              <span className="tmeta">
                {keys}
                {keys && st && ' · '}
                {st && <span className={`ts-${a!.s}`}>{st}</span>}
              </span>
            )}
          </>
        ),
      };
    }
    case 'rel':
    case 'prel':
      return {
        icon,
        name,
        title: r.kind === 'prel' ? (r.rel.miss ?? undefined) : REL_KIND[r.rel.kind ?? ''],
        body: (
          <>
            <span className={`tn1${r.kind === 'prel' ? ' mono' : ''}`}>{r.label}</span>
            {r.meta && <span className={`tmeta${r.kind === 'prel' && r.rel.miss ? ' ts-miss' : ''}`}>{r.meta}</span>}
          </>
        ),
      };
    case 'cons':
    case 'ix':
      return {
        icon,
        name,
        body: (
          <>
            <span className="tn1 mono">{r.label}</span>
            {r.kind === 'cons' && <span className="tmeta">{r.ck}</span>}
          </>
        ),
      };
    case 'trash':
      return {
        icon,
        name,
        title: `${r.label} — ${r.meta}`,
        body: (
          <>
            <span className="tn1">{r.label}</span>
            {r.meta && <span className="tmeta">{r.meta}</span>}
          </>
        ),
      };
    case 'term':
      return {
        icon,
        name,
        title: r.dom || undefined,
        body: (
          <>
            <span className="tn1">{mark(r.label)}</span>
            <span className="tmeta mono">{mark(r.abbr)}</span>
          </>
        ),
      };
    default:
      return {
        icon,
        name,
        body: (
          <>
            <span className="tn1">{r.label}</span>
            <span className="tmeta">엔터티 {r.ents.length}</span>
          </>
        ),
      };
  }
}
