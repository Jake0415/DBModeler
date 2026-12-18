/**
 * 공식 ERD 인쇄 전용 화면(/print/erd/:exportId#rt= — @neodb/domain ERD_PRINT_PATH). 셸 · 세션 없이 렌더 입력만 받아 용지 한 장 크기의 SVG 하나로 그린다:
 * worker(T-P3-502)가 헤드리스 Chromium으로 열어 window.__erdReady(ErdRenderMeta)를 기다린 뒤 page.pdf · screenshot · svg[data-erd-root] 직렬화.
 * 오류(401 토큰 · 404 · 409 · 응답 모양)는 화면 문구 + window.__erdError { status, reason } — worker는 이것으로 실패를 기록한다.
 * 관계선 끝 모양은 모델 화면 IeMarkers, 선 경로는 edgePath, 배치는 positionsOf(erdPrint.layoutErd) — 모델 화면과 같은 부품.
 * CSP(style-src 'self', TP3503-02): <style> 요소 · 마크업 style 속성을 쓰지 않는다 — 고정 스타일은 print-erd.css, 용지 @page는 CSSOM(applyPageSheet),
 * SVG 모양은 표현 속성(fill · stroke · font-size)이라 직렬화한 SVG 파일에도 남는다.
 * 토큰(TP3503-01 · F-1054 · D-098): rt는 주소 fragment(#rt=)에서만 읽고(서버 · 접근 로그 · Referer로 가지 않음) 읽은 즉시 주소 · 기록에서 지운다.
 * render-input에는 헤더 X-NeoDB-Render-Token으로 싣는다(쿼리 없음). 문서 referrer 정책과 render-input 요청 모두 no-referrer.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import type { ErdRenderMeta } from '@neodb/domain';
import { IeMarkers } from '../model/canvas/markers';
import { HEAD_PX, PX_PER_MM, ROW_PX, TITLE_ROW_MM, applyPageSheet, errorText, layoutErd, renderInputOnce, renderTokenOf, stripRenderToken, type ErdPrintError, type PrintErdInput } from './erdPrint';
import '../../styles/print-erd.css';

declare global {
  interface Window {
    __erdReady?: ErdRenderMeta;
    __erdError?: ErdPrintError;
  }
}

/** 직렬화한 SVG도 같은 색이 나오게 — 화면 토큰(CSS 변수) 대신 실제 색 */
const FG = '#333';
const BG = '#fff';
const HEAD_BG = '#f2f2f2';
const LABEL = '#555';

export function PrintErdPage() {
  const { exportId = '' } = useParams();
  const { hash } = useLocation();
  // 처음 읽은 토큰을 붙든다 — 주소에서 지운 뒤에도 같은 값(일회 요청은 renderInputOnce가 한 번만). fragment만 읽는다(F-1054)
  const [rt] = useState(() => renderTokenOf(hash));
  useLayoutEffect(() => {
    stripRenderToken(window);
  }, []);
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
  // 용지 규칙을 먼저 붙이고(CSSOM) 그다음 알린다 — 효과는 선언 차례로 돈다
  useEffect(() => (lay ? applyPageSheet(document, lay.page.widthMm, lay.page.heightMm) : undefined), [lay]);
  // 다 그린 뒤 알린다(그린 DOM이 붙은 다음 효과) — 오류도 같은 때
  useEffect(() => {
    if (lay) window.__erdReady = lay.meta;
    else if (state && 'error' in state) window.__erdError = state.error;
  }, [lay, state]);

  // React 19는 <meta>를 head로 올린다 — 이 경로에서만 referrer 정책 no-referrer
  const referrer = <meta name="referrer" content="no-referrer" />;
  if (!state)
    return (
      <>
        {referrer}
        <div className="caption muted">불러오는 중…</div>
      </>
    );
  if ('error' in state || !lay)
    return (
      <>
        {referrer}
        <div role="alert" className="caption">
          {errorText('error' in state ? state.error : { status: 0, reason: 'invalid' })}
        </div>
      </>
    );
  const { page, title } = lay;
  const tb = state.input.titleBlock;
  const rowH = TITLE_ROW_MM * PX_PER_MM;
  const keyW = title.w * 0.32;
  return (
    <>
      {referrer}
      <svg id="erd" data-erd-root="" xmlns="http://www.w3.org/2000/svg" width={`${page.widthMm}mm`} height={`${page.heightMm}mm`} viewBox={`0 0 ${page.widthPx} ${page.heightPx}`} fontFamily="sans-serif">
        <IeMarkers fg={FG} bg={BG} />
        <g transform={`translate(${lay.tx} ${lay.ty}) scale(${lay.scale})`}>
          {lay.lines.map((l) => (
            <g key={l.id}>
              <path className={`rel${l.ends.dashed ? ' dash' : ''}`} d={l.d} fill="none" stroke={FG} strokeWidth={1.2} strokeDasharray={l.ends.dashed ? '5 3' : undefined} markerStart={`url(#${l.ends.start})`} markerEnd={`url(#${l.ends.end})`} />
              {l.label ? (
                <text className="rl" x={l.lx} y={l.ly} fontSize={10} fill={LABEL}>
                  {l.label}
                </text>
              ) : null}
            </g>
          ))}
          {lay.boxes.map((b) => (
            <g key={b.id} className="ent" data-id={b.id}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={4} fill={BG} stroke={FG} strokeWidth={1} />
              <rect className="hd" x={b.x + 0.5} y={b.y + 0.5} width={b.w - 1} height={HEAD_PX - 1} rx={4} fill={HEAD_BG} stroke={FG} strokeWidth={1} />
              <text className="ent-t" x={b.x + 10} y={b.y + 19} fontSize={13} fontWeight={600}>
                {b.title}
              </text>
              {b.rows.map((r, i) => (
                <text key={i} className={`row${r.key ? ' k' : ''}`} x={b.x + 10} y={b.y + HEAD_PX + 14 + i * ROW_PX} fontSize={11} fontWeight={r.key ? 600 : undefined}>
                  {r.key ? '🔑 ' : ''}
                  {r.text}
                </text>
              ))}
            </g>
          ))}
        </g>
        <g className="title-block">
          <rect x={title.x} y={title.y} width={title.w} height={title.h} fill={BG} stroke={FG} />
          {tb.map(([k, v], i) => (
            <g key={k}>
              <text x={title.x + 8} y={title.y + rowH * (i + 1) - 4} fontSize={11}>
                {k}
              </text>
              <text x={title.x + keyW} y={title.y + rowH * (i + 1) - 4} fontSize={11}>
                {v}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </>
  );
}
