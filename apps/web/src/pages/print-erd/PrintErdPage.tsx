/**
 * 공식 ERD 인쇄 전용 화면(/print/erd/:exportId?rt= — @neodb/domain ERD_PRINT_PATH). 셸 · 세션 없이 렌더 입력만 받아 용지 한 장 크기의 SVG 하나로 그린다:
 * worker(T-P3-502)가 헤드리스 Chromium으로 열어 window.__erdReady(ErdRenderMeta)를 기다린 뒤 page.pdf · screenshot · svg#erd 직렬화.
 * 오류(401 토큰 · 404 · 409 · 응답 모양)는 화면 문구 + window.__erdError { status, reason } — worker는 이것으로 실패를 기록한다.
 * 관계선 끝 모양은 모델 화면 IeMarkers, 선 경로는 edgePath, 배치는 positionsOf(erdPrint.layoutErd) — 모델 화면과 같은 부품.
 */
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { ERD_RENDER_TOKEN_PARAM, type ErdRenderMeta } from '@neodb/domain';
import { IeMarkers } from '../model/canvas/markers';
import { HEAD_PX, PX_PER_MM, ROW_PX, TITLE_ROW_MM, errorText, layoutErd, renderInputOnce, type ErdPrintError, type PrintErdInput } from './erdPrint';

declare global {
  interface Window {
    __erdReady?: ErdRenderMeta;
    __erdError?: ErdPrintError;
  }
}

/** 직렬화한 SVG도 같은 색이 나오게 — 모델 화면 토큰(--fg-2 · --bg)을 SVG 안에서 정한다 */
const SVG_STYLE = `#erd{--fg-2:#333;--bg:#fff;font-family:sans-serif}#erd .ent rect{fill:#fff;stroke:#333;stroke-width:1}#erd .ent .hd{fill:#f2f2f2}#erd .ent-t{font-size:13px;font-weight:600}#erd .row{font-size:11px}#erd .row.k{font-weight:600}#erd path.rel{fill:none;stroke:#333;stroke-width:1.2}#erd path.rel.dash{stroke-dasharray:5 3}#erd .rl{font-size:10px;fill:#555}#erd .title-block rect{fill:#fff;stroke:#333}#erd .title-block text{font-size:11px}`;

export function PrintErdPage() {
  const { exportId = '' } = useParams();
  const [sp] = useSearchParams();
  const rt = sp.get(ERD_RENDER_TOKEN_PARAM);
  const [state, setState] = useState<{ input: PrintErdInput } | { error: ErdPrintError } | null>(() => (rt ? null : { error: { status: 401, reason: 'missing' } }));
  useEffect(() => {
    if (!rt) return;
    let live = true;
    void renderInputOnce(exportId, rt).then((r) => {
      if (live) setState(r.ok ? { input: r.data } : { error: r.error });
    });
    return () => {
      live = false;
    };
  }, [exportId, rt]);
  const lay = useMemo(() => (state && 'input' in state ? layoutErd(state.input) : null), [state]);
  // 다 그린 뒤 알린다(그린 DOM이 붙은 다음 효과) — 오류도 같은 때
  useEffect(() => {
    if (lay) window.__erdReady = lay.meta;
    else if (state && 'error' in state) window.__erdError = state.error;
  }, [lay, state]);

  if (!state) return <div className="caption muted">불러오는 중…</div>;
  if ('error' in state || !lay)
    return (
      <div role="alert" className="caption">
        {errorText('error' in state ? state.error : { status: 0, reason: 'invalid' })}
      </div>
    );
  const { page, title } = lay;
  const tb = state.input.titleBlock;
  const rowH = TITLE_ROW_MM * PX_PER_MM;
  const keyW = title.w * 0.32;
  return (
    <>
      <style id="erd-page">{`@page { size: ${page.widthMm}mm ${page.heightMm}mm; margin: 0 } html, body { margin: 0; padding: 0; background: #fff }`}</style>
      <svg id="erd" xmlns="http://www.w3.org/2000/svg" width={`${page.widthMm}mm`} height={`${page.heightMm}mm`} viewBox={`0 0 ${page.widthPx} ${page.heightPx}`}>
        <style>{SVG_STYLE}</style>
        <IeMarkers />
        <g transform={`translate(${lay.tx} ${lay.ty}) scale(${lay.scale})`}>
          {lay.lines.map((l) => (
            <g key={l.id}>
              <path className={`rel${l.ends.dashed ? ' dash' : ''}`} d={l.d} markerStart={`url(#${l.ends.start})`} markerEnd={`url(#${l.ends.end})`} />
              {l.label ? (
                <text className="rl" x={l.lx} y={l.ly}>
                  {l.label}
                </text>
              ) : null}
            </g>
          ))}
          {lay.boxes.map((b) => (
            <g key={b.id} className="ent" data-id={b.id}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={4} />
              <rect className="hd" x={b.x + 0.5} y={b.y + 0.5} width={b.w - 1} height={HEAD_PX - 1} rx={4} />
              <text className="ent-t" x={b.x + 10} y={b.y + 19}>
                {b.title}
              </text>
              {b.rows.map((r, i) => (
                <text key={i} className={`row${r.key ? ' k' : ''}`} x={b.x + 10} y={b.y + HEAD_PX + 14 + i * ROW_PX}>
                  {r.key ? '🔑 ' : ''}
                  {r.text}
                </text>
              ))}
            </g>
          ))}
        </g>
        <g className="title-block">
          <rect x={title.x} y={title.y} width={title.w} height={title.h} />
          {tb.map(([k, v], i) => (
            <g key={k}>
              <text x={title.x + 8} y={title.y + rowH * (i + 1) - 4}>
                {k}
              </text>
              <text x={title.x + keyW} y={title.y + rowH * (i + 1) - 4}>
                {v}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </>
  );
}
