/**
 * 시스템 전체 ERD(영역 묶음 보기 — 목업 #sysview 127줄 · b-sys 2674 ~ 2690 · sysFit 2083 · miniSys 2045) · ?sys=1 로 바로 열림(BH-model-010).
 * 영역 카드(이름 · ‘지금 영역’ · 담당 · 상태) — 3열 격자로 겹치지 않게 놓고, 두 번 클릭 · ‘열기’ = 그 영역 모델 화면(109). 조회 전용 — 편집 키 · 편집 단추는 토스트(112).
 * 확대 막대(30 ~ 200% · ×1.2 · 배율 글 = 100% · 맞춤 = 모든 카드 경계 기준 — 113) · 휠 = 이동 · Ctrl+휠 = 포인터 기준 확대 · 미니맵(카드 · 보이는 범위, 누르면 그 점으로 · Home = 맞춤).
 * 카드 머리 ‘엔터티 <n> · 미준수 <m> · <상태>’(목업 2717). 지금 영역은 작업본의 라이브 엔터티 수(참조 제외) · 준수율 막대의 미준수 수(사본 보기 ?snap=이면 서버 집계), 다른 영역은 서버 값(영역 목록 tables · bad). 미준수 수를 모르면(읽는 중 · 볼 수 있는 모델 없음) 그 자리를 뺀다.
 * 공통 카드(.sys-common — 목업 2714) = 머리 · 설명만. 카드 안 공통 엔터티 목록 · [참조로 가져오기]는 601 대기(다른 영역 확정본 조회 API 없음).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { snapOf } from '../../model-confirm/host';
import type { ModelCtx } from '../registry';
import { useAreaBads, useAreas } from '../../system/useCatalog';
import { useRel } from '../relations/relStore';
import { cardBox, centerOn, commonBox, fitView, miniOf, zoomAt, zoomBy, type View } from './sysLayout';

/** 카드 상태 글(목업 model.html 2713 — 결재 중 = ‘검토 중’ · 확정 = ‘확정’ · 작업 = ‘v<n> 작업 중’) */
const stateText = (v: { ver: number; state: string }): string => (v.state === 'review' ? '검토 중' : v.state === 'confirmed' ? '확정' : `v${v.ver} 작업 중`);
export const SYS_RO = '시스템 전체 ERD는 조회 전용입니다 — 업무 영역으로 돌아가 편집하세요';

export function SystemView({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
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
        onPointerDown={(ev) => {
          const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect();
          setV((o) => centerOn(o, mini, ev.clientX - r.left, ev.clientY - r.top, W, H));
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'Home') {
            ev.preventDefault();
            fit();
          }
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
        </div>
      </div>
      {cv ? createPortal(zoomEl, cv) : zoomEl}
      {miniEl && (cv ? createPortal(miniEl, cv) : miniEl)}
    </div>
  );
}
