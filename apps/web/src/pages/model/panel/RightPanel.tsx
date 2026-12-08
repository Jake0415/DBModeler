/**
 * 우측 패널 #rp — 목업 panel 1196 ~ 1254줄 · openPanel/autoPanel 774 ~ 790줄.
 * 종류는 registry.panelKinds(앞 order부터 먼저 맞는 것): 엔터티 선택 = 엔터티 패널(탭 = registry.entityTabs), 아무것도 고르지 않음 = 영역 요약.
 * 603의 모델 검증(check) · 확정 신청(confirm) 패널은 같은 자리에 등록으로 붙는다(603w).
 */
import { useRef, useState, type KeyboardEvent } from 'react';
import type { EntitySnap } from '@neodb/model-doc';
import * as ed from '../edits';
import { entityTabs, panelKinds, type ModelCtx } from '../registry';

export function RightPanel({ ctx, wide, onWide, onClose }: { ctx: ModelCtx; wide: boolean; onWide(): void; onClose(): void }) {
  const kind = panelKinds.find((k) => k.match(ctx));
  if (!kind) return null;
  const C = kind.Component;
  return (
    <aside className={`rpanel open${wide ? ' wide' : ''}`} id="rp" aria-label="우측 패널">
      <div className="rp-head">
        <div className="t">
          <h2 id="rp-title">{kind.title(ctx)}</h2>
          <span className="grow" />
          <button type="button" className="iconbtn u-w-28 u-h-28" id="rp-wide" aria-label="패널 넓히기/좁히기" title="패널 넓히기 · 좁히기" aria-pressed={wide} onClick={onWide}>
            ↔
          </button>
          <button type="button" className="iconbtn u-w-28 u-h-28" id="rp-close" aria-label="패널 닫기" onClick={onClose}>
            ×
          </button>
        </div>
      </div>
      <div className="rp-body" id="rp-body">
        <C ctx={ctx} />
      </div>
    </aside>
  );
}

/** 엔터티 패널 — 부제 · 탭(탭 전환에 확인 창 없음 · ←→ Home End — BH-model-246 · 247) */
export function EntityPanel({ ctx }: { ctx: ModelCtx }) {
  const e = ctx.items.entities.find((x) => x.id === ctx.selected)!;
  const tabs = entityTabs.filter((t) => !t.when || t.when(ctx));
  const [cur, setCur] = useState(tabs[0]?.id ?? '');
  const btns = useRef<Array<HTMLButtonElement | null>>([]);
  const at = Math.max(0, tabs.findIndex((t) => t.id === cur));
  const T = tabs[at];
  const onKey = (ev: KeyboardEvent) => {
    const k = ev.key;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(k)) return;
    ev.preventDefault();
    const i = k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : (at + (k === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    setCur(tabs[i]!.id);
    btns.current[i]?.focus();
  };
  return (
    <>
      <div className="rp-sub">
        <span className="mono">{e.phys || '—'}</span>
        {e.ref ? ' · 공통 참조' : ''}
      </div>
      <div className="tabs" role="tablist" aria-label="엔터티 패널" onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              btns.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`rpt-${t.id}`}
            aria-selected={i === at}
            aria-controls={`rpp-${t.id}`}
            tabIndex={i === at ? 0 : -1}
            className={`tab${i === at ? ' on' : ''}`}
            onClick={() => setCur(t.id)}
          >
            {t.label(e, ctx)}
          </button>
        ))}
      </div>
      {T && (
        <div role="tabpanel" id={`rpp-${T.id}`} aria-labelledby={`rpt-${T.id}`}>
          <T.Component ctx={ctx} entity={e} />
        </div>
      )}
    </>
  );
}

/** 엔터티 탭(BH-model-297 · 454 · 455) — 엔터티명 · 테이블명 · 표준화 대상 · 정의. 분류 · 서브타입은 P5라 숨김 */
export function EntityInfoTab({ ctx, entity: e }: { ctx: ModelCtx; entity: EntitySnap }) {
  const ro = ctx.access.state !== 'show' || !!e.ref;
  const [v, setV] = useState(e.desc);
  const skip = useRef(false);
  const [live, setLive] = useState('');
  return (
    <div>
      <div className="sr-only" aria-live="polite">
        {live}
      </div>
      <dl className="kv">
        <dt>엔터티명</dt>
        <dd>{e.name}</dd>
        <dt>테이블명</dt>
        <dd className="mono">{e.phys || '—'}</dd>
        <dt>표준화 대상</dt>
        <dd>{e.ref ? '아니오 — 공통 참조' : '예'}</dd>
        {ro && (
          <>
            <dt>정의</dt>
            <dd id="ent-desc">{e.desc || '없음'}</dd>
          </>
        )}
      </dl>
      {!ro && (
        <div className="field">
          <label htmlFor="ent-desc">정의</label>
          <textarea
            className="input"
            id="ent-desc"
            rows={3}
            value={v}
            onChange={(ev) => setV(ev.target.value)}
            onKeyDown={(ev) => {
              ev.stopPropagation();
              if (ev.key === 'Escape') {
                skip.current = true;
                setV(e.desc);
                ev.currentTarget.blur();
              }
            }}
            onBlur={() => {
              if (skip.current) {
                skip.current = false;
                return;
              }
              if (v !== e.desc && ctx.actions.guard()) {
                ed.setEntityDesc(ctx.doc, e.id, v);
                setLive('정의 저장됨');
              }
            }}
          />
          <div className="caption muted u-mt-4">엑셀 정의서로 가져온 테이블 설명도 여기에 들어옵니다 · 비어 있으면 모델 검증에서 경고</div>
        </div>
      )}
    </div>
  );
}

/** 영역 요약 — 아무것도 고르지 않았을 때(BH-model-243). 미준수 엔터티 목록은 504 */
export function AreaSummary({ ctx }: { ctx: ModelCtx }) {
  const lp = ctx.layout === 'L' ? '논리' : ctx.layout === 'P' ? `물리(${ctx.system.dbms})` : '논리 · 물리 통합';
  return (
    <div>
      <div className="rp-sub">
        {ctx.area.name} · {lp}
      </div>
      <dl className="kv">
        <dt>엔터티</dt>
        <dd>{ctx.items.entities.length}</dd>
        <dt>관계</dt>
        <dd>{ctx.items.relations.length}</dd>
      </dl>
      <h3 className="u-mt-12">접속자</h3>
      <ul className="plain">
        <li>{ctx.me.name} (나)</li>
        {ctx.state.others.map((o) => {
          const ent = o.editing ? ctx.items.entities.find((x) => x.id === o.editing) : null;
          return (
            <li key={o.id}>
              {o.name} · {o.mode === 'edit' ? `편집 중${ent ? ` — ${ent.name}` : ''}` : '조회'}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
