/**
 * 406c 확장 등록 — 도구 막대(관계 30 · 논리/물리/통합 50 · 시스템 전체 70) · 띠(참조 50 · 게이트 A 60) · 패널(게이트 A 5 · 관계 20) ·
 * 엔터티 탭(제약·인덱스 20 · 관계 50) · 겹침(해소 창 · 자식 고르기 · 시스템 전체) · 키(R · Alt+1/2/3 · 관계 Delete · 시스템 전체 편집 키) ·
 * 훅(keyOps · keyFlow · physOf · 엔터티 클릭 · 관계선 클릭 · 참조 태그).
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { keyOps } from '../keys';
import { ConstraintTab } from '../panel/ConstraintTab';
import { RelationPanel, relTitle } from '../panel/RelationPanel';
import { RelationsTab } from '../panel/RelationsTab';
import { GateBanner, GatePanel } from '../phys/Gate';
import { makePhysOf, modeKey, parseMode, type Mode, type PhysCtx } from '../phys/physView';
import { usePhysCtx } from '../phys/usePhys';
import { RefBanner, RefTag, selectedRef } from '../refs/refs';
import {
  registerBanner,
  registerEntityTab,
  registerKey,
  registerOverlay,
  registerPanel,
  registerToolbar,
  setEntityClick,
  setHold,
  setSaveDefer,
  setKeyFlow,
  setKeyOps,
  setOnRelationSelect,
  setPhysOf,
  setRefLabel,
  type ModelCtx,
} from '../registry';
import { SYS_RO, SystemView } from '../system/SystemView';
import { setSystemView } from '../system/sysToggle';
import { CHILD_HINT, ModeSeg, RelToolButton, startRelTool, SysButton } from '../toolbar/RelTool';
import { PickerOverlay } from './ChildPicker';
import { DupOverlay } from './DupDialog';
import { edgeFkOf, setEdgeFk } from '../canvas/edgeFk';
import { fkNameOf, physFkMissing } from '../phys/physView';
import { enterMode, makeRel, pickXor, setMode } from './flows';
import { keyFlow } from './KeyBand';
import { RelPreview } from './RelPreview';
import { deferSource, holdSource, live, relState, resetRel, setRel } from './relStore';

const SYS_HOLD = { msg: SYS_RO };

const pcLive: { pc: PhysCtx | null } = { pc: null };

/** 화면 문맥을 확장 훅에 넣고 · 열 때 상태 초기화(?sys=1 · ?mode= · 마지막 보기) */
function RelOverlay({ ctx }: { ctx: ModelCtx }) {
  live.ctx = ctx;
  const pc = usePhysCtx(ctx);
  pcLive.pc = pc;
  const physOf = useMemo(() => makePhysOf(pc), [pc]);
  useLayoutEffect(() => setPhysOf(physOf), [physOf]);
  // 통합 보기 관계선의 FK 글자(BH-model-188) — 제약 탭 · 관계 패널과 같은 판정(physFkMissing · fkNameOf)
  const items = ctx.items;
  useLayoutEffect(() => {
    setEdgeFk((r) => edgeFkOf(r, physFkMissing(items, r), fkNameOf(items, r, pc)));
    return () => setEdgeFk(null);
  }, [items, pc]);
  const [sp] = useSearchParams();
  const restored = useRef('');
  useEffect(() => {
    resetRel();
    // 주소 진입(?sys=1)도 도구 막대 · 트리 링크와 같은 전환(TP3054-03)
    if (sp.get('sys') === '1') setSystemView(ctx, true);
    return () => resetRel();
    // 영역이 바뀔 때만
  }, [ctx.area.id]);
  // 주소 · 기억한 보기 복원은 타입 매핑을 읽은 뒤에(TP2406c-06 — 읽는 동안 물리로 가면 타입 미정으로 그림)
  useEffect(() => {
    if (!pc.ready || restored.current === ctx.area.id) return;
    restored.current = ctx.area.id;
    const sys = sp.get('sys') === '1';
    let m: Mode | null = parseMode(sp.get('mode'));
    if (!m) {
      try {
        m = parseMode(localStorage.getItem(modeKey(ctx.me.id, ctx.area.id)));
      } catch {
        m = null;
      }
    }
    // 주소 · 기억한 보기로 열 때는 안내 토스트 없이(012) — 그 경우 게이트 A 점검은 띠의 [점검 보기]로
    if (m && m !== 'L' && !sys) {
      setRel({ gateSeen: true });
      setMode(ctx, m, true);
    }
  }, [ctx.area.id, pc.ready]);
  // Alt+1/2/3 — 문서 어디서나(도구 막대 초점 포함). 입력 칸 · 시스템 전체에서는 무시(목업 2200 · 103 — TP2406c-08)
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      const m = MODE_KEY[ev.code];
      if (!ev.altKey || ev.ctrlKey || ev.metaKey || !m || ev.defaultPrevented || relState().sys) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      ev.preventDefault();
      if (live.ctx && pcLive.pc) enterMode(live.ctx, m, pcLive.pc);
    };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, []);
  useEffect(() => {
    if (relState().gate) setRel({ gate: null });
  }, [ctx.selected]);
  useEffect(() => {
    if (ctx.tool !== 'rel') setRel({ parent: null, menu: false, xor: null });
  }, [ctx.tool]);
  return (
    <>
      <RelPreview />
      <DupOverlay ctx={ctx} />
      <PickerOverlay ctx={ctx} />
      <SystemView ctx={ctx} />
    </>
  );
}

const EDIT_KEYS = new Set(['Delete', 'Backspace', 'Enter', 'Insert', 'F2']);
const MODE_KEY: Record<string, Mode> = { Digit1: 'L', Digit2: 'P', Digit3: 'A' };

let done = false;
export function registerRelExt() {
  if (done) return;
  done = true;
  setKeyOps(keyOps);
  setHold(holdSource(SYS_HOLD));
  setSaveDefer(deferSource);
  setKeyFlow(keyFlow);
  setRefLabel(RefTag);
  setOnRelationSelect((r) => {
    const ctx = live.ctx;
    if (!ctx || relState().sys) return;
    // 배타 관계 묶기 도구 — 선 클릭은 고르기(BH-model-208 ~ 210)
    if (ctx.tool === 'rel' && relState().xor) return pickXor(ctx, r.id);
    ctx.actions.select(r.id);
    ctx.actions.openPanel();
  });
  setEntityClick((id) => {
    const ctx = live.ctx;
    if (!ctx || ctx.tool !== 'rel') return false;
    const st = relState();
    // 배타 도구에서는 엔터티 클릭이 관계를 만들지 않는다(선만 고른다)
    if (st.xor) return true;
    if (!st.parent) {
      setRel({ parent: id, menu: false });
      ctx.actions.setHint(CHILD_HINT);
      return true;
    }
    const from = st.parent;
    setRel({ parent: null });
    ctx.actions.setTool('select');
    makeRel(ctx, from, id, st.relType);
    return true;
  });

  registerToolbar({ id: 'rel', order: 30, edit: true, render: (ctx) => <RelToolButton ctx={ctx} /> });
  registerToolbar({ id: 'lp', order: 50, render: (ctx) => <ModeSeg ctx={ctx} /> });
  registerToolbar({ id: 'sep-lp', order: 55, render: () => <span className="sep" /> });
  registerToolbar({ id: 'sys', order: 70, render: (ctx) => <SysButton ctx={ctx} /> });

  registerBanner({ id: 'ref', order: 50, render: (ctx) => (selectedRef(ctx) && !relState().sys ? <RefBanner ctx={ctx} /> : null) });
  registerBanner({ id: 'gate', order: 60, render: (ctx) => (ctx.layout !== 'L' && !relState().sys ? <GateBanner ctx={ctx} /> : null) });

  registerPanel({ id: 'gate', order: 5, match: () => !!relState().gate, title: () => '모델 검증', Component: GatePanel });
  registerPanel({ id: 'relation', order: 20, match: (ctx) => ctx.items.relations.some((r) => r.id === ctx.selected), title: relTitle, Component: RelationPanel });

  registerEntityTab({ id: 'cons', order: 20, label: () => '제약·인덱스', when: (ctx) => ctx.layout !== 'L', Component: ConstraintTab });
  registerEntityTab({ id: 'rels', order: 50, label: (e, ctx) => `관계 ${ctx.items.relations.filter((r) => r.from === e.id || r.to === e.id).length}`, Component: RelationsTab });

  registerOverlay({ id: 'rel', order: 10, Component: RelOverlay });

  registerKey({
    id: 'rel',
    order: 10,
    handle: (e, ctx, single) => {
      const st = relState();
      const mod = e.ctrlKey || e.metaKey;
      if (st.sys) {
        if (EDIT_KEYS.has(e.key) || (single && !mod && !e.altKey && /^[emr]$/i.test(e.key)) || (mod && /^[zy]$/i.test(e.key))) {
          ctx.actions.toast(SYS_RO, 'info');
          return true;
        }
        return false;
      }
      if (e.key === 'Escape' && (st.parent || st.menu || st.xor)) {
        setRel({ parent: null, menu: false, xor: null });
        return false;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && ctx.items.relations.some((r) => r.id === ctx.selected)) {
        setRel({ relDel: ctx.selected });
        ctx.actions.openPanel();
        return true;
      }
      if (single && !mod && !e.altKey && e.key.toLowerCase() === 'r') {
        if (!ctx.actions.guard()) return true;
        const sel = ctx.items.entities.find((x) => x.id === ctx.selected && !x.ref);
        if (sel) setRel({ picker: sel.id });
        else startRelTool(ctx);
        return true;
      }
      return false;
    },
  });
}
