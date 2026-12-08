/**
 * 게이트 A 띠(#ban-gate — 목업 111줄 · drawGate 2615) · 점검 패널(#pn-check 자리 게이트 모드 — 335 · 339).
 * 등급은 ‘경고’만(F-009 · 01 §11.1) — 막지 않는다. 모델 검증 패널 전체(표준 · 구조 · 확정 신청)는 504가 같은 자리를 이어받는다.
 */
import { useEffect } from 'react';
import type { ModelCtx } from '../registry';
import { enterMode, setMode } from '../relations/flows';
import { setRel, useRel } from '../relations/relStore';
import { gateA, gateBannerParts, gatePanelText, unmappedIn } from './gateA';
import { usePhysCtx } from './usePhys';

export function GateBanner({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  const pc = usePhysCtx(ctx);
  if (ctx.layout === 'L' || st.sys) return null;
  const g = gateA(ctx.items, pc);
  const [b, rest] = gateBannerParts(g, ctx.layout);
  const pmemo = ctx.items.memos.filter((m) => m.view === 'phys').length;
  const next = () => {
    const um = new Set(g.rows.filter((r) => r.unmapped || r.untyped).map((r) => r.entity.id));
    const pos = new Map(ctx.items.views.find((v) => v.id === 'all')?.pos.map((p) => [p.entity, p]) ?? []);
    const list = ctx.items.entities.filter((e) => um.has(e.id)).sort((p, q) => (pos.get(p.id)?.y ?? 0) - (pos.get(q.id)?.y ?? 0) || (pos.get(p.id)?.x ?? 0) - (pos.get(q.id)?.x ?? 0));
    if (!list.length) return ctx.actions.toast('미매핑 항목이 없습니다', 'info');
    const i = list.findIndex((e) => e.id === ctx.selected);
    const t = list[(i + 1) % list.length]!;
    ctx.actions.select(t.id);
    ctx.actions.toast(`‘${t.name}’ — 미매핑 ${unmappedIn(g, t.id)}개 · ${i + 2 > list.length ? 1 : i + 2}/${list.length}`, 'info');
  };
  return (
    <div className={`banner ${g.count ? 'warning' : 'success'}`} id="ban-gate" style={{ display: 'flex' }}>
      <div className="grow" id="ban-gate-t">
        <b>{b}</b>
        {rest}
      </div>
      {ctx.layout === 'A' && (
        <button type="button" className="btn sm" id="b-nextum" onClick={next}>
          다음 미매핑으로
        </button>
      )}
      {ctx.layout === 'A' && pmemo > 0 && (
        <button type="button" className="btn sm ghost" id="b-pmemo" onClick={() => enterMode(ctx, 'P', pc)}>
          물리 메모 {pmemo} — 물리에서 보기
        </button>
      )}
      <button
        type="button"
        className="btn sm"
        id="b-gate"
        onClick={() => {
          setRel({ gate: { label: ctx.layout === 'A' ? '물리 보기로 열기' : '경고 확인 후 계속', live: false } });
          ctx.actions.openPanel();
        }}
      >
        점검 보기
      </button>
    </div>
  );
}

/** 우측 패널 ‘모델 검증’ — 게이트 A 모드(맨 위 띠 · 경고 목록 · [경고 확인 후 계속]) */
export function GatePanel({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  const pc = usePhysCtx(ctx);
  const g = gateA(ctx.items, pc);
  useEffect(() => {
    document.getElementById('gate-go')?.focus();
  }, []);
  if (!st.gate) return null;
  const go = () => {
    setRel({ gateSeen: true, gate: null });
    setMode(ctx, 'P', true);
    ctx.actions.toast(g.count ? `경고 ${g.count}건을 남긴 채 물리 모델을 열었습니다` : '점검 통과 — 물리 모델을 열었습니다', 'info');
  };
  const groups: Array<[string, typeof g.rows]> = [
    ['테이블명', g.rows.filter((r) => r.code === 'table')],
    ['컬럼 · 타입', g.rows.filter((r) => r.code === 'attr')],
    ['명명 템플릿', g.rows.filter((r) => r.code === 'naming')],
  ];
  return (
    <div id="pn-check" data-gate="1">
      <div className={`banner ${g.count ? 'warning' : 'success'}`} id="gate-head">
        <div className="grow">{gatePanelText(g.count)}</div>
      </div>
      {st.gate.live && (
        <div className="sr-only" aria-live="polite" id="gate-live">
          물리 반영 전 점검(게이트 A) — 경고 {g.count}건. [경고 확인 후 계속]을 누르면 물리 모델이 열립니다
        </div>
      )}
      {groups
        .filter(([, l]) => l.length)
        .map(([t, l]) => (
          <div key={t} className="u-mt-8">
            <div className="section-t">
              {t} <span className="badge b-warning">경고 {l.length}</span>
            </div>
            <ul className="ag-imp">
              {l.map((r) => (
                <li key={`${r.entity.id}-${r.attr?.id ?? ''}-${r.code}`}>
                  <a
                    href="#"
                    onClick={(ev) => {
                      ev.preventDefault();
                      ctx.actions.select(r.entity.id);
                    }}
                  >
                    {r.entity.name}
                    {r.attr ? `.${r.attr.name}` : ''}
                  </a>{' '}
                  — {r.label}
                </li>
              ))}
            </ul>
          </div>
        ))}
      <div className="flex u-mt-8">
        <span className="grow" />
        <button type="button" className="btn sm primary" id="gate-go" onClick={go}>
          {st.gate.label}
        </button>
      </div>
    </div>
  );
}
