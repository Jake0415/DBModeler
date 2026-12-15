/**
 * 우측 패널 #rp — 목업 panel 1196 ~ 1254줄 · openPanel/autoPanel 774 ~ 790줄.
 * 종류는 registry.panelKinds(앞 order부터 먼저 맞는 것): 엔터티 선택 = 엔터티 패널(탭 = registry.entityTabs), 아무것도 고르지 않음 = 영역 요약.
 * 603의 모델 검증(check) · 확정 신청(confirm) 패널은 같은 자리에 등록으로 붙는다(603w).
 */
import { useRef, useState, type KeyboardEvent } from 'react';
import type { EntitySnap } from '@neodb/model-doc';
import { sendTree } from '../../../shell/treeCmdBus';
import * as ed from '../edits';
import { entityTabs, panelKinds, type ModelCtx } from '../registry';
import { RefPanelBanner } from '../refs/refs';
import { CLS_WORD, badCount, clsHint, entityCls } from './entityCls';
import { EntityClsRows, SubtypeRows } from './W2Rows';
import { LibraryRow } from './W2Library';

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
        <span className="mono">{ctx.layout !== 'P' ? e.phys || '—' : e.name}</span>
        {` · 분류 ${entityCls(e)}`}
        {e.ref ? ' · 공통 참조' : ''}
      </div>
      {e.ref && <RefPanelBanner ctx={ctx} e={e} />}
      {e.reqDoc && (
        <div className="flex u-mb-8 u-gap-8">
          <span className="badge b-info">엔터티 용어 신청 중</span>
          <span className="caption muted">
            분류어 ‘{CLS_WORD[clsHint(e) as keyof typeof CLS_WORD] ?? clsHint(e)}’ → _{clsHint(e)}
          </span>
        </div>
      )}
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

/** 엔터티 탭(BH-model-297 · 454 · 455 · 539 ~ 543) — 엔터티명 · 테이블명 · 분류 · 단계 · 유형(T-P5-405) · 표준화 대상 · 서브타입(T-P5-405) · 정의 */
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
        <EntityClsRows ctx={ctx} e={e} />
        <dt>표준화 대상</dt>
        <dd>{e.ref ? '아니오 — 공통 참조' : '예'}</dd>
        <SubtypeRows ctx={ctx} e={e} />
        {ro && (
          <>
            <dt>정의</dt>
            <dd id="ent-desc">{e.desc || '없음'}</dd>
          </>
        )}
      </dl>
      <LibraryRow ctx={ctx} e={e} />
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

/** 영역 요약 — 아무것도 고르지 않았을 때(BH-model-243 · 244 — 목업 panel 1205 ~ 1207: 미준수 엔터티 항목 클릭 = 그 엔터티 선택 · 가운데로) */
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
      <div className="section-t">미준수 엔터티</div>
      {ctx.items.entities
        .filter((e) => badCount(e) > 0)
        .map((e) => (
          <button key={e.id} type="button" className="cand" data-goto={e.id} onClick={() => sendTree({ type: 'select', area: ctx.area.id, kind: 'entity', id: e.id, fit: true, jump: true })}>
            <span className="grow">{e.name}</span>
            <span className="badge b-warning">{badCount(e)}</span>
          </button>
        ))}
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
