/**
 * 모델 트리의 자료(T-P3-706) — 지금 시스템 · 업무 영역 · 펼친 영역의 모델 · 펼침 기억을 모아 보이는 행(buildTree)을 만든다.
 * - 시스템: 모델 화면이 올린 영역의 시스템 · 화면이 연 시스템 중 나중 것 → 마지막에 연 시스템 → 볼 수 있는 첫 시스템.
 * - 지금 영역: 모델 계열 주소의 area → 마지막에 연 영역 → 첫 영역(목업 famArea · dbm-last-area 3030).
 * - 시스템 · 영역은 API가 조회 범위로 거른 그대로 보인다(R-11). 화면이 올린 자료는 지금 모델 화면이고 올린 사용자 · 지금 세션 · 지금 조회 범위일 때만 —
 *   모델 화면을 떠나면 서버에서 다시 읽는다(제출 뒤 볼 수 없는 작업본이 남지 않게). DDL · 산출물 화면은 물리(테이블 · 컬럼 · 제약)로 보인다.
 * - 펼침은 사용자 · 영역 버전마다 기억하고, 캔버스 선택 때문에 펼친 것은 기억하지 않는다(autoOpen).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import type { Area } from '@neodb/api-client';
import { canUser } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../context';
import { areasKey, useAreas, useSystems } from '../pages/system/useCatalog';
import { meToActor, rulesCtxFor } from '../session/access';
import { CONFIRMED_WHY, REVIEW_WHY, SNAP_WHY, areaEditWhy, buildTree, findCount, foldKeys, type Flt, type TreeArea, type TreeNode } from './objTreeRows';
import { treeDataLive, useTreeBridge, type TreeData } from './treeCmdBus';
import { areaModelKey, areaModelRoot, loadAreaModel } from './treeSource';
import { readTree, saveTree } from './treeStore';

const FAMILY = ['/model', '/standardize', '/term-wizard','/ddl', '/outputs'];
const PHYS = ['/ddl', '/outputs'];
const STALE = 60_000;

/** 화면이 올린 자료만 있고 영역 목록에 없을 때(목록을 읽는 중 · 읽지 못함)의 영역 */
const stubArea = (d: TreeData): Area => ({ id: d.area, systemCode: d.system, name: d.areaName, description: '', owner: null, ownerName: null, reviewStep: null, submittedAt: null, tables: 0, off: false, rev: 0, version: { ver: 0, state: 'edit', baseVer: null, rev: 0, work: null } });

export function useTreeModel(o: { curSys: string | null; min: boolean; q: string; flt: Flt }) {
  const me = useMeData();
  const today = useToday();
  const api = useApi();
  const loc = useLocation();
  const br = useTreeBridge();
  const [st, setSt] = useState(() => ({ uid: me.id, ...readTree(me.id) }));
  let store = st;
  if (st.uid !== me.id) setSt((store = { uid: me.id, ...readTree(me.id) }));
  const actor = meToActor(me);
  const live =
    br.onPage &&
    br.data &&
    br.data.user === me.id &&
    treeDataLive() &&
    canUser({ ...rulesCtxFor(actor, today), systemOfArea: (a) => (a === br.data!.area ? br.data!.system : null) }, actor, 'model.view', { area: br.data.area })
      ? br.data
      : null;

  /* ----- 시스템 · 영역 ----- */
  const systems = useSystems(true, { passive: true }).data;
  const pageSys = br.onPage ? (live?.system ?? null) : null;
  const [lastSys, setLastSys] = useState<string | null>(pageSys ?? o.curSys);
  useEffect(() => {
    if (o.curSys) setLastSys(o.curSys);
  }, [o.curSys]);
  useEffect(() => {
    if (pageSys) setLastSys(pageSys);
  }, [pageSys]);
  const known = (c: string | null | undefined) => !!c && !!systems?.some((s) => s.code === c);
  const sysCode = pageSys ?? (known(lastSys) ? lastSys! : known(store.sys) ? store.sys : (systems?.[0]?.code ?? live?.system ?? null));
  const system = systems?.find((s) => s.code === sysCode) ?? null;
  const areasQ = useAreas(known(sysCode) ? sysCode : null, { passive: true });
  const areas = useMemo(() => {
    const list = (areasQ.data ?? []).filter((a) => !a.off);
    return live && live.system === sysCode && !list.some((a) => a.id === live.area) ? [...list, stubArea(live)] : list;
  }, [areasQ.data, live, sysCode]);

  const qs = new URLSearchParams(loc.search);
  const family = FAMILY.includes(loc.pathname) && !qs.has('sys');
  const urlArea = family ? (qs.get('area') ?? (br.onPage ? (live?.area ?? null) : null)) : null;
  const has = (id: string | null | undefined) => !!id && areas.some((a) => a.id === id);
  const famArea = has(urlArea) ? urlArea : null;
  const cur = famArea ?? (has(store.area) ? store.area : live && has(live.area) ? live.area : (areas[0]?.id ?? null));
  // 마지막에 연 시스템 · 영역 기억
  useEffect(() => {
    const p = { ...(sysCode && known(sysCode) ? { sys: sysCode } : {}), ...(famArea ? { area: famArea } : {}) };
    if (!Object.keys(p).length) return;
    saveTree(me.id, p);
    setSt((s) => (s.uid === me.id ? { ...s, ...p } : s));
  }, [me.id, sysCode, system, famArea]);

  /* ----- 펼침 ----- */
  const [auto, setAuto] = useState<ReadonlySet<string>>(new Set());
  const keyOf = (a: Area) => `${a.systemCode}:${a.id}@v${a.version.ver}`;
  const verKey = new Map(areas.map((a) => [a.id, keyOf(a)]));
  const isOpen = (area: string, nid: string, def: boolean) => store.tog[verKey.get(area) ?? '']?.[nid] ?? (auto.has(`${area}|${nid}`) || def);
  const setOpen = useCallback(
    (list: Array<{ area: Area; nid: string; open: boolean }>) =>
      setSt((s) => {
        const tog = { ...s.tog };
        for (const x of list) tog[keyOf(x.area)] = { ...tog[keyOf(x.area)], [x.nid]: x.open };
        saveTree(s.uid, { tog });
        return { ...s, tog };
      }),
    [],
  );

  /* ----- 열지 않은 영역의 모델 ----- */
  const qc = useQueryClient();
  // 모델 화면을 떠남 — 앞서 읽어 둔 그 영역 자료를 버리고 영역 상태(편집 · 결재 중)부터 다시 읽는다
  const pageArea = live ? `${live.system}\n${live.area}` : null;
  const lastPage = useRef(pageArea);
  useLayoutEffect(() => {
    const was = lastPage.current;
    lastPage.current = pageArea;
    if (!was || was === pageArea) return;
    const [s, a] = was.split('\n') as [string, string];
    void qc.resetQueries({ queryKey: areaModelRoot(me.id, a), predicate: (x) => x.state.data !== undefined });
    void qc.invalidateQueries({ queryKey: areasKey(s) });
  }, [pageArea]);
  // DDL · 산출물 화면 — 그 화면이 올린 버전(basis)을 읽는다(BH-ddl-026). 아직 모르면(읽는 중 · 열람 제한) 그 영역은 읽지 않는다
  const physPage = PHYS.includes(loc.pathname);
  const physData = physPage && br.data && br.data.basis !== undefined && br.data.user === me.id && treeDataLive() && br.data.area === famArea ? br.data : null;
  const basisOf = (id: string) => (physPage && id === famArea ? physData?.basis : null);
  const want = o.min ? [] : areas.filter((a) => a.id !== live?.area && basisOf(a.id) !== undefined && (o.q.trim() || isOpen(a.id, 'area', a.id === cur)));
  const loads = useQueries({
    queries: want.map((a) => {
      const basis = basisOf(a.id) ?? null;
      return { queryKey: areaModelKey(me.id, a, system, basis), queryFn: ({ signal }: { signal: AbortSignal }) => loadAreaModel(api, a, system, me.id, basis, signal), staleTime: STALE, retry: false, refetchOnWindowFocus: false };
    }),
  });
  const snap = qs.has('snap') && loc.pathname === '/model';
  // 물리 화면(DDL · 산출물)은 물리, 모델 화면은 그 화면의 보기(논리 · 물리 · 통합)를 모든 영역에(목업 pageMode)
  const mode = live?.mode ?? (physPage ? 'P' : 'L');
  const list: TreeArea[] = areas.map((area) => {
    if (live && area.id === live.area) {
      const w = live.editWhy;
      const why = w === null || w === 'hidden' ? w : snap ? SNAP_WHY : area.version.state === 'review' ? REVIEW_WHY : area.version.state === 'confirmed' ? CONFIRMED_WHY : w;
      return { area, data: why === w ? live : { ...live, editWhy: why } };
    }
    // 다시 읽다 실패하면(볼 수 없게 됨 등) 앞서 읽은 것도 보이지 않는다
    const load = loads[want.indexOf(area)];
    const m = load?.isError ? undefined : load?.data;
    if (!m) return { area, data: null };
    // DDL · 산출물 화면의 지금 영역은 조회 전용(BH-ddl-026)
    const editWhy = physPage && area.id === cur ? 'hidden' : areaEditWhy(area, { me, today, sysName: system?.name ?? area.systemCode });
    return {
      area,
      data: { ...m, trash: editWhy === 'hidden' ? null : m.trash, mode, area: area.id, areaName: area.name, viewId: '', inView: new Set(m.entities.map((e) => e.id)), selected: null, editWhy, user: me.id, system: area.systemCode },
    };
  });

  // 화면 선택(캔버스 · DDL의 강조 테이블) → 그 행이 보이게 펼친다(저장하지 않음 — 사용자가 접어 둔 것은 그대로, 목업 3486)
  const screen = live ?? physData;
  const sel = screen?.selected ?? null;
  const selAttr = sel ? (screen?.selectedAttr ?? null) : null;
  const selRef = !!sel && !!list.find((x) => x.area.id === screen!.area)?.data?.entities.find((e) => e.id === sel)?.ref;
  useEffect(() => {
    if (!screen || !sel) return;
    const add = ['area', selRef ? 'fgrp' : 'egrp', ...(selAttr ? [`e:${sel}`] : [])].map((n) => `${screen.area}|${n}`);
    setAuto((s) => (add.every((k) => s.has(k)) ? s : new Set([...s, ...add])));
  }, [screen?.area, sel, selAttr, selRef]);
  const loading = new Set(want.filter((_, i) => loads[i]?.isPending).map((a) => a.id));
  const failed = new Set(want.filter((_, i) => loads[i]?.isError).map((a) => a.id));

  const nodes = buildTree(list, { cur, q: o.q, flt: o.flt, isOpen, onPage: br.onPage });
  const found = o.q.trim() ? findCount(list, o.q, o.flt) : 0;
  const toggle = (n: TreeNode, v?: boolean) => n.open !== null && setOpen([{ area: n.area, nid: n.nid, open: v ?? !n.open }]);
  // 아직 읽지 않은 영역의 ‘모두 펼치기’ — 먼저 영역을 펼치고(그래서 읽고) 자료가 오면 나머지를 펼친다
  const [pendFold, setPendFold] = useState<string | null>(null);
  const fold = (n: TreeNode, open: boolean) => {
    if (open && !n.data) setPendFold(n.area.id);
    setOpen(foldKeys(n).map((nid) => ({ area: n.area, nid, open })));
  };
  // 사용자가 바뀌면 앞 사용자의 자동 펼침을 비운다
  const [uid, setUid] = useState(me.id);
  if (uid !== me.id) {
    setUid(me.id);
    setAuto(new Set());
    setPendFold(null);
  }
  const pendNode = pendFold ? nodes.find((n) => n.nid === 'area' && n.area.id === pendFold && n.data) : undefined;
  useEffect(() => {
    if (!pendNode) return;
    setPendFold(null);
    setOpen(foldKeys(pendNode).map((nid) => ({ area: pendNode.area, nid, open: true })));
  }, [!!pendNode]);
  const openAll = (ns: TreeNode[]) => setOpen(ns.map((n) => ({ area: n.area, nid: n.nid, open: true })));
  return { system, sysCode, areas, cur, famArea, screen: screen && { area: screen.area, selected: screen.selected, selectedAttr: screen.selectedAttr }, mode, onPage: br.onPage, nodes, found, loading, failed, toggle, fold, openAll, urlArea: qs.get('area'), sysErd: loc.pathname === '/model' && qs.has('sys') };
}
