/**
 * 시스템 전체 ERD(영역 묶음 보기 — 목업 #sysview 127줄 · b-sys 2674 ~ 2690 · sysFit 2083 · miniSys 2045) · ?sys=1 로 바로 열림(BH-model-010).
 * 영역 카드(이름 · ‘지금 영역’ · 담당 · 상태) — 3열 격자로 겹치지 않게 놓고, 두 번 클릭 · ‘열기’ = 그 영역 모델 화면(109). 조회 전용 — 편집 키 · 편집 단추는 토스트(112).
 * 확대 막대(30 ~ 200% · ×1.2 · 배율 글 = 100% · 맞춤 = 모든 카드 경계 기준 — 113) · 휠 = 이동 · Ctrl+휠 = 포인터 기준 확대 · 미니맵(카드 · 보이는 범위, 테두리를 끌면 따라가고 밖을 누르면 그 점으로 · 방향키 이동 · Home = 맞춤 — F-517).
 * 카드 머리 ‘엔터티 <n> · 미준수 <m> · <상태>’(목업 2717). 지금 영역은 작업본의 라이브 엔터티 수(참조 제외) · 준수율 막대의 미준수 수(사본 보기 ?snap=이면 서버 집계), 다른 영역은 서버 값(영역 목록 tables · bad). 미준수 수를 모르면(읽는 중 · 볼 수 있는 모델 없음) 그 자리를 뺀다.
 * 공통 카드(.sys-common — 목업 2714 · 2877 ~ 2880) = 머리 · 설명 + 공통 영역 확정본 엔터티 행 · [참조로 가져오기](T-P5-105 — modelRefsListCandidates · refImport).
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../../context';
import { snapOf } from '../../model-confirm/host';
import type { ModelCtx } from '../registry';
import { useAreaBads, useAreas } from '../../system/useCatalog';
import { useRel } from '../relations/relStore';
import { setSystemView } from './sysToggle';
import { cardBox, commonBox, fitView, inFrame, miniOf, miniPoint, panTo, viewCenter, zoomAt, zoomBy, type View } from './sysLayout';

/** 미니맵 방향키 — 화면의 10%(Shift 50%)씩(목업 32 B) */
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** 카드 상태 글(목업 model.html 2713 — 결재 중 = ‘검토 중’ · 확정 = ‘확정’ · 작업 = ‘v<n> 작업 중’) */
const stateText = (v: { ver: number; state: string }): string => (v.state === 'review' ? '검토 중' : v.state === 'confirmed' ? '확정' : `v${v.ver} 작업 중`);
export const SYS_RO = '시스템 전체 ERD는 조회 전용입니다 — 업무 영역으로 돌아가 편집하세요';

/** 이미 연 모델 화면에서 ?sys=1 링크(트리 ‘시스템 전체 ERD’)를 누르면 열고, 그 값이 빠진 주소로 가면 닫는다 — 처음 열 때는 relations/register가 정한다 */
function useSysParam(ctx: ModelCtx) {
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const loc = useLocation();
  const type = useNavigationType();
  const on = new URLSearchParams(loc.search).get('sys') === '1';
  const was = useRef({ key: loc.key, on, search: loc.search });
  useEffect(() => {
    const p = was.current;
    was.current = { key: loc.key, on, search: loc.search };
    if (p.key === loc.key) return;
    // 다른 값만 바꿔치기(REPLACE)한 주소는 사용자가 닫아 둔 보기를 다시 열지 않는다. 같은 주소의 링크를 다시 누르면 라우터가 REPLACE로 보낸다
    if (on && (!p.on || type === 'PUSH' || p.search === loc.search)) setSystemView(ctxRef.current, true);
    else if (!on && p.on) setSystemView(ctxRef.current, false);
  }, [loc.key, loc.search, on, type]);
}

/** 공통 영역 = 이름에 ‘공통’이 들어간 같은 시스템의 업무 영역(목업 2877 ~ 2880 ‘공통’ 묶음 — 실제 자료에서는 그 영역의 최신 확정본 엔터티) */
export const isCommonArea = (name: string): boolean => name.includes('공통');

/**
 * 공통 카드 행(T-P5-105 · BH-model-110 · 111 — 목업 2878 ~ 2880): 공통 영역 최신 확정본의 엔터티마다 이름 · 물리명 · 상태.
 * 이미 참조 중 = ‘참조 중’ 배지, 이 영역에 같은 엔터티가 있으면 ‘사용 중’, 아니면 [참조로 가져오기](편집 역할이 없으면 숨김, 지금 못 하면 흐리게 + 이유).
 * 가져오면 캔버스로 돌아가 그 참조를 고른다(목업 __importRef 1958).
 */
function CommonRows({ ctx }: { ctx: ModelCtx }) {
  const api = useApi();
  const q = useQuery({
    queryKey: ['ref-candidates', ctx.area.id],
    staleTime: 10_000,
    queryFn: async () => {
      const r = await api.call('modelRefsListCandidates', { path: { areaId: ctx.area.id } }).catch(() => null);
      return r && r.ok ? r.data.items.filter((a) => isCommonArea(a.name) && a.baseVer !== null) : [];
    },
  });
  if (ctx.access.state === 'hidden' && !q.data?.length) return null;
  const rows = (q.data ?? []).flatMap((a) => a.entities.map((e) => ({ a, e })));
  const refd = (src: string, id: string) => ctx.items.entities.some((x) => x.ref && x.ref.area === src && x.ref.id === id);
  const own = (id: string, phys: string) => ctx.items.entities.some((x) => !x.ref && (x.id === id || (!!phys && x.phys === phys)));
  const dim = ctx.access.state === 'dim' ? ctx.access.reason : null;
  // 시스템 전체 ERD는 조회 전용(쓰기 보류) — 캔버스로 먼저 돌아간 뒤 가져오고 그 참조를 고른다(목업 1958 b-sys → sel)
  const take = async (src: string, id: string) => {
    setSystemView(ctx, false);
    const nid = await ctx.g.importRef(src, id, { card: true });
    if (nid) ctx.actions.select(nid);
  };
  return (
    <>
      {rows.map(({ a, e }) => (
        <div className="refrow" key={`${a.areaId}/${e.id}`}>
          <b className="grow">{e.name}</b>
          <span className="mono faint">{e.phys}</span>
          {refd(a.areaId, e.id) || e.reason === 'already_ref' ? (
            <span className="badge">참조 중</span>
          ) : own(e.id, e.phys) ? (
            <span className="badge">사용 중</span>
          ) : ctx.access.state === 'hidden' ? null : (
            <button type="button" className="btn sm" aria-disabled={dim ? 'true' : undefined} title={dim ?? undefined} onClick={() => (dim ? ctx.actions.toast(dim, 'info') : void take(a.areaId, e.id))}>
              참조로 가져오기
            </button>
          )}
        </div>
      ))}
    </>
  );
}

export function SystemView({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  useSysParam(ctx);
  if (!st.sys) return null;
  return <SysBody ctx={ctx} />;
}

function SysBody({ ctx }: { ctx: ModelCtx }) {
  const nav = useNavigate();
  const areas = (useAreas(ctx.system.code).data ?? []).filter((a) => !a.off);
  // 지금 영역 카드 = 작업본의 라이브 엔터티 수(참조 제외 — 목업 2713 mo.E.filter(x => !x.ref)) · 저장 전 추가 · 삭제도 바로. 다른 영역 = 서버 목록 tables
  // 사본 보기(?snap=)는 ctx.items가 과거 사본이라 세지 않고 현재 버전의 서버 집계(목업 2713 — !snapDoc일 때만 화면 E · TP3024-R1-01)
  const snapView = snapOf(useLocation().search) !== null;
  const liveN = ctx.items.entities.filter((e) => !e.ref).length;
  const countOf = (a: { id: string; tables: number }) => (a.id === ctx.area.id && !snapView ? liveN : a.tables);
  const bads = useAreaBads(ctx.system.code).data;
  const badText = (id: string) => {
    const n = id === ctx.area.id && !snapView ? ctx.bad : bads?.get(id);
    return n === undefined ? '' : ` · 미준수 ${n}`;
  };
  // 맞춤 · 미니맵은 공통 카드까지 모든 카드 기준(목업 sysFit — .grp 전체)
  const boxes = [...areas.map((_, i) => cardBox(i)), commonBox(areas.length)];
  const common = boxes[areas.length]!;
  const [v, setV] = useState<View>({ z: 1, x: 0, y: 0 });
  const host = useRef<HTMLDivElement>(null);
  const ban = useRef<HTMLDivElement>(null);
  const size = () => ({ W: host.current?.clientWidth ?? 0, H: host.current?.clientHeight ?? 0 });
  const fit = () => {
    const { W, H } = size();
    const b = ban.current, top0 = b && b.offsetHeight ? b.offsetTop + b.offsetHeight + 12 : 112;
    setV(fitView(boxes, W, H, top0));
  };
  // 열 때 · 카드 수가 바뀔 때 맞춤(목업 b-sys → sysFit)
  useLayoutEffect(fit, [areas.length]);
  // 열려 있는 동안 #cv data-sys="1"(목업 cv.dataset.sys) — 캔버스(영역) 미니맵을 숨겨 미니맵이 하나만 보이게(F-665: 겹친 두 미니맵 중 아래 것을 잡는 경합)
  useLayoutEffect(() => {
    const cv = document.getElementById('cv');
    if (!cv) return;
    cv.dataset.sys = '1';
    return () => {
      delete cv.dataset.sys;
    };
  }, []);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      if (ev.ctrlKey) {
        const r = el.getBoundingClientRect();
        setV((o) => zoomAt(o, ev.clientX - r.left, ev.clientY - r.top, o.z * (ev.deltaY < 0 ? 1.1 : 0.9)));
      } else setV((o) => ({ ...o, x: o.x - ev.deltaX, y: o.y - ev.deltaY }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const open = (id: string) => void nav(`/model?area=${encodeURIComponent(id)}`);
  const { W, H } = size();
  const mini = miniOf(boxes, v, W, H);
  const cv = typeof document !== 'undefined' ? document.getElementById('cv') : null;
  /** 미니맵을 누르고 있는 동안 — 누른 점과 화면 가운데의 차이(지도 좌표). 테두리 밖을 누르면 0 */
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const pointOf = (ev: ReactPointerEvent<SVGSVGElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return { px: ev.clientX - r.left, py: ev.clientY - r.top };
  };
  const miniDown = (ev: ReactPointerEvent<SVGSVGElement>) => {
    if (!mini || ev.button !== 0) return;
    ev.preventDefault();
    ev.currentTarget.focus({ preventScroll: true });
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    const { px, py } = pointOf(ev);
    const w = miniPoint(mini, px, py);
    if (inFrame(mini, px, py)) {
      const c = viewCenter(v, W, H);
      drag.current = { dx: w.x - c.x, dy: w.y - c.y };
    } else {
      drag.current = { dx: 0, dy: 0 };
      setV((o) => panTo(o, mini, w.x, w.y, W, H));
    }
  };
  const miniMove = (ev: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!mini || !d) return;
    const { px, py } = pointOf(ev);
    const w = miniPoint(mini, px, py);
    setV((o) => panTo(o, mini, w.x - d.dx, w.y - d.dy, W, H));
  };
  const miniUp = () => {
    drag.current = null;
  };
  const miniEl = mini && (
    <div className="cv-mini" id="sys-mini-box" style={{ zIndex: 12 }}>
      <svg
        id="sys-mini"
        width={180}
        height={120}
        tabIndex={0}
        role="application"
        aria-roledescription="미니맵"
        aria-label={`미니맵 — 업무 영역 ${areas.length}개 · 공통 · 테두리 = 지금 보이는 범위`}
        style={{ touchAction: 'none' }}
        onPointerDown={miniDown}
        onPointerMove={miniMove}
        onPointerUp={miniUp}
        onPointerCancel={miniUp}
        onLostPointerCapture={miniUp}
        onKeyDown={(ev) => {
          const a = ARROWS[ev.key];
          if (!a && ev.key !== 'Home') return;
          ev.preventDefault();
          if (!a) return fit();
          ev.stopPropagation();
          const f = ev.shiftKey ? 0.5 : 0.1;
          setV((o) => {
            const c = viewCenter(o, W, H);
            return panTo(o, mini, c.x + (a[0] * f * W) / o.z, c.y + (a[1] * f * H) / o.z, W, H);
          });
        }}
      >
        {mini.rects.map((r, i) => (
          <rect key={areas[i]?.id ?? 'common'} data-area={areas[i]?.id} data-common={areas[i] ? undefined : ''} x={r.x} y={r.y} width={r.w} height={r.h} rx={1} opacity={0.6} fill={areas[i]?.id === ctx.area.id ? 'var(--ink)' : 'var(--border-strong)'} />
        ))}
        <rect data-frame="" x={mini.frame.x} y={mini.frame.y} width={mini.frame.w} height={mini.frame.h} fill="var(--ink)" fillOpacity={0.06} stroke="var(--ink)" strokeWidth={1} />
      </svg>
    </div>
  );
  // 확대 막대도 미니맵처럼 캔버스(#cv) 위로 — 본 캔버스의 확대 막대(#zi)가 덮지 않게(BH-model-113)
  const zoomEl = (
    <div className="cv-zoom" id="sys-zoom" role="group" aria-label="확대 · 축소" style={{ zIndex: 12 }}>
      <button type="button" id="sys-zo" aria-label="축소" onClick={() => setV((o) => zoomBy(o, 1 / 1.2))}>
        −
      </button>
      <button type="button" className="mono" id="sys-zl" title="100%로" onClick={() => setV((o) => ({ ...o, z: 1 }))}>
        {Math.round(v.z * 100)}%
      </button>
      <button type="button" id="sys-zi" aria-label="확대" onClick={() => setV((o) => zoomBy(o, 1.2))}>
        +
      </button>
      <button type="button" id="sys-fit" title="모든 영역 카드가 보이게" onClick={fit}>
        맞춤
      </button>
    </div>
  );
  return (
    <div id="sysview" ref={host} role="region" aria-label="시스템 전체 ERD" style={{ display: 'block', background: 'var(--bg)', zIndex: 6, overflow: 'hidden' }}>
      <div className="banner info sys-ban" id="sys-ban" ref={ban}>
        <div className="grow">
          <b>시스템 전체 ERD · 조회 전용</b> — {ctx.system.name}의 모든 업무 영역. 카드를 두 번 누르면 그 영역의 모델 화면으로 갑니다.
        </div>
      </div>
      <div id="sysworld" style={{ transform: `translate(${v.x}px,${v.y}px) scale(${v.z})` }}>
        {areas.map((a, i) => (
          <div
            key={a.id}
            className="grp sys-area"
            data-area={a.id}
            style={{ left: boxes[i]!.x, top: boxes[i]!.y }}
            tabIndex={0}
            role="group"
            aria-label={`${a.name} 영역`}
            title="더블클릭하면 이 업무 영역을 엽니다"
            onDoubleClick={() => open(a.id)}
            onKeyDown={(e) => e.key === 'Enter' && open(a.id)}
          >
            <div className="flex">
              <b>{a.name}</b>
              {a.id === ctx.area.id && <span className="badge b-info">지금 영역</span>}
              <span className="grow" />
              <a
                href={`/model?area=${encodeURIComponent(a.id)}`}
                onClick={(e) => {
                  e.preventDefault();
                  open(a.id);
                }}
              >
                열기
              </a>
            </div>
            <div className="caption muted">
              엔터티 {countOf(a)}{badText(a.id)} · {stateText(a.version)}
            </div>
            <div className="u-flex u-wrap u-gap-4 u-mt-12" aria-hidden="true">
              {Array.from({ length: Math.min(countOf(a), 18) }, (_, k) => (
                <span key={k} className="sys-chip" />
              ))}
            </div>
          </div>
        ))}
        <div className="grp sys-common" style={{ left: common.x, top: common.y }} role="group" aria-label="공통 카드">
          <h4>공통</h4>
          <div className="caption muted u-mb-8">여러 업무 영역이 함께 쓰는 엔터티</div>
          <CommonRows ctx={ctx} />
        </div>
      </div>
      {cv ? createPortal(zoomEl, cv) : zoomEl}
      {miniEl && (cv ? createPortal(miniEl, cv) : miniEl)}
    </div>
  );
}
