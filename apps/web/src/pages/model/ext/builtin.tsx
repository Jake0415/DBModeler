/**
 * 모델 화면 기본 등록(T-P2-406) — 도구 막대(선택 · 엔터티 · 메모 · 자동 배치 · 되돌리기 · 다시 실행) · 안내 띠(조회 전용 · 연결 끊김 · 300 넘음 · #ban-lock 자리) ·
 * 우측 패널(엔터티 · 영역 요약) · 엔터티 탭(속성 · 엔터티). 406c · 406g는 같은 방식으로 자기 파일에서 등록한다.
 * 편집 도구: 역할 없음 = 숨김(BH-model-096) · 지금 못 함 = 흐리게 + aria-disabled + 툴팁 끝 이유(095 · 097).
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { bigBanner, toolTip } from '../modelRules';
import { AttrTab } from '../panel/AttrTab';
import { SecTab } from '../panel/SecTab';
import { AreaSummary, EntityInfoTab, EntityPanel } from '../panel/RightPanel';
import { SnapBanner } from '../../model-confirm/SnapBanner';
import { snapBanner } from '../../model-confirm/confirmRules';
import { SyncBanner, showSync } from '../phys/SyncBanner';
import { BAN_ORDER, registerBanner, registerEntityTab, registerPanel, registerToolbar, useHold, type ModelCtx, type Tool } from '../registry';

/** 편집 도구 단추 — 숨김 · 흐리게는 판정(access) 그대로 */
export function EditButton(p: { ctx: ModelCtx; id?: string; title: string; on?: boolean; label?: string; onClick(): void; children: ReactNode; disabled?: boolean }) {
  const a = p.ctx.access;
  const hold = useHold();
  if (a.state === 'hidden') return null;
  const dim = a.state === 'dim' || !!p.disabled || !!hold;
  return (
    <button
      type="button"
      id={p.id}
      className={`tb${p.on ? ' on' : ''}`}
      data-edit=""
      title={hold ? `${p.title} — ${hold.msg}` : toolTip(p.title, a)}
      aria-label={p.label}
      aria-pressed={p.on === undefined ? undefined : p.on}
      aria-disabled={dim || undefined}
      // 흐린 도구는 탭 순서에서 뺀다(목업 model.html 2877 — BH-model-095)
      tabIndex={dim ? -1 : undefined}
      style={dim ? { opacity: 0.35 } : undefined}
      onClick={() => {
        if (!dim) p.onClick();
        else if (a.state === 'dim' || hold) p.ctx.actions.guard();
      }}
    >
      {p.children}
    </button>
  );
}

const toolBtn = (tool: Tool, title: string, text: string, key: string) => (ctx: ModelCtx) => (
  <EditButton ctx={ctx} title={`${title} (${key})`} on={ctx.tool === tool} onClick={() => ctx.actions.setTool(ctx.tool === tool ? 'select' : tool)}>
    {text} <kbd>{key}</kbd>
  </EditButton>
);

export function registerBuiltin() {
  registerToolbar({
    id: 'select',
    order: 10,
    render: (ctx) => (
      <button type="button" className={`tb${ctx.tool === 'select' ? ' on' : ''}`} data-tool="select" title="선택 (V)" aria-label="선택 도구" aria-pressed={ctx.tool === 'select'} onClick={() => ctx.actions.setTool('select')}>
        ↖<kbd>V</kbd>
      </button>
    ),
  });
  registerToolbar({ id: 'entity', order: 20, edit: true, render: toolBtn('entity', '엔터티', '엔터티', 'E') });
  registerToolbar({ id: 'memo', order: 40, edit: true, render: toolBtn('memo', '메모', '메모', 'M') });
  registerToolbar({ id: 'sep1', order: 45, render: () => <span className="sep" /> });
  registerToolbar({
    id: 'layout',
    order: 60,
    edit: true,
    render: (ctx) => (
      <EditButton ctx={ctx} id="b-layout" title="자동 배치" disabled={ctx.layoutBusy} onClick={() => ctx.actions.autoLayout()}>
        {ctx.layoutBusy ? '배치 계산 중…' : '자동 배치'}
      </EditButton>
    ),
  });
  registerToolbar({ id: 'sep2', order: 85, render: () => <span className="sep" /> });
  registerToolbar({
    id: 'undo',
    order: 90,
    edit: true,
    render: (ctx) => (
      <EditButton ctx={ctx} id="b-undo" title="내 편집 되돌리기 (Ctrl+Z)" label="되돌리기" onClick={() => ctx.actions.undo()}>
        ↶
      </EditButton>
    ),
  });
  registerToolbar({
    id: 'redo',
    order: 91,
    edit: true,
    render: (ctx) => (
      <EditButton ctx={ctx} id="b-redo" title="다시 실행 (Ctrl+Y)" label="다시 실행" onClick={() => ctx.actions.redo()}>
        ↷
      </EditButton>
    ),
  });

  // 논리 변경 대기 띠(T-P3-015a)
  registerBanner({ id: 'sync', order: BAN_ORDER.sync, render: (ctx) => (showSync(ctx) ? <SyncBanner ctx={ctx} /> : null) });
  // 603 잠금 띠(#ban-lock — 확정본 · 제출 사본 보기 · 검토 중, 603w)
  registerBanner({ id: 'lock', order: BAN_ORDER.lock, render: (ctx) => (ctx.confirm && snapBanner(ctx.confirm.view) ? <SnapBanner ctl={ctx.confirm} /> : null) });
  registerBanner({
    id: 'view',
    order: BAN_ORDER.view,
    render: (ctx) =>
      ctx.access.state === 'dim' && ctx.access.banner ? (
        <div className="banner" id="ban-view" style={{ display: 'flex' }}>
          <div className="grow">
            {ctx.access.banner.text} <Link to={ctx.access.banner.href}>담당 시스템 추가 요청</Link>
          </div>
        </div>
      ) : null,
  });
  registerBanner({
    id: 'off',
    order: BAN_ORDER.off,
    render: (ctx) =>
      ctx.state.conn === 'offline' ? (
        <div className="banner danger" id="ban-off" style={{ display: 'flex' }}>
          <div className="grow">
            <b>연결 끊김</b> —{' '}
            {/* 목업 model.html 107 · 382줄 문구가 기본(끊긴 직후 · 편집 전 · 보관 진행 중 포함 — T-P2-706f · TP2706f-01). 보관이 실패로 확인된 때만 ‘이 화면에만’(ERD-10 · TP2406r-05) */}
            {ctx.state.keepFailed && !ctx.state.kept
              ? '서버에 저장되지 않은 편집은 이 화면에만 있습니다. 다시 연결되면 서버본이 그대로일 때 바로 저장합니다.'
              : '서버에 저장되지 않은 편집은 이 브라우저에 복구 사본으로 보관합니다(마이페이지 › 복구 사본). 다시 연결되면 서버본이 그대로일 때 바로 저장하고, 그 사이 바뀌었으면 비교해서 고르게 합니다.'}
          </div>
          <button type="button" className="btn sm" id="ban-off-b" onClick={() => ctx.actions.reconnect()}>
            다시 연결
          </button>
        </div>
      ) : null,
  });
  registerBanner({
    id: 'big',
    order: BAN_ORDER.big,
    render: (ctx) => {
      const t = bigBanner(ctx.items.entities.length);
      return t ? (
        <div className="banner warning" id="ban-big" style={{ display: 'flex' }}>
          <div className="grow" id="ban-big-t">
            {t}
          </div>
        </div>
      ) : null;
    },
  });

  registerPanel({ id: 'entity', order: 50, match: (ctx) => !!ctx.selected && ctx.items.entities.some((e) => e.id === ctx.selected), title: (ctx) => {
    const e = ctx.items.entities.find((x) => x.id === ctx.selected)!;
    return ctx.layout === 'P' ? e.phys || e.name : e.name;
  }, Component: EntityPanel });
  registerPanel({ id: 'summary', order: 1000, match: () => true, title: () => '업무 영역 요약', Component: AreaSummary });

  registerEntityTab({ id: 'attrs', order: 10, label: (e) => `속성 ${e.attrs.length}`, Component: AttrTab });
  registerEntityTab({ id: 'sec', order: 30, label: () => '보안', Component: SecTab }); // G6F08 BH-model-246(목업 1222 탭 순서)
  registerEntityTab({ id: 'entity', order: 40, label: () => '엔터티', Component: EntityInfoTab });
}
