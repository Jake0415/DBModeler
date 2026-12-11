// 논리 변경 대기 띠 #ban-sync(F-904 · BH-model-500 · 501 — 목업 model.html 109 · 2635 ~ 2644)
import type { ModelCtx } from '../registry';
import { relState } from '../relations/relStore';
import { pendingText } from './physSync';

/** 보일 때 — 물리 · 통합이고 대기가 있을 때(시스템 전체 보기 아님) */
export const showSync = (ctx: ModelCtx): boolean => ctx.layout !== 'L' && !relState().sys && !!ctx.sync && !ctx.sync.taking && ctx.sync.list.length > 0;

/** 모델 검증 패널의 동기화 묶음 제목 */
export const syncSummary = (): HTMLElement | null => document.querySelector<HTMLElement>('#pn-check details[data-g="sync"] summary');

export function SyncBanner({ ctx }: { ctx: ModelCtx }) {
  const s = ctx.sync!;
  const [b, rest] = pendingText(s.list);
  const view = () => {
    ctx.confirm?.open('check');
    // 패널이 열리며 첫 항목에 초점을 준 뒤
    setTimeout(() => {
      const t = syncSummary();
      const d = t?.closest('details');
      if (d) d.open = true;
      t?.scrollIntoView?.({ block: 'start' });
      t?.focus({ preventScroll: true });
    }, 50);
  };
  return (
    <div className="banner info" id="ban-sync" style={{ display: 'flex' }}>
      <div className="grow" id="ban-sync-t">
        <b>{b}</b>
        {rest}
      </div>
      <button type="button" className="btn sm" id="sync-view" onClick={view}>
        변경 보기
      </button>
      <button type="button" className={`btn sm${s.why ? ' disabled' : ''}`} id="sync-go" title={s.why ?? undefined} aria-disabled={s.why ? true : undefined} onClick={() => (s.why ? ctx.actions.toast(s.why, 'info') : s.apply())}>
        물리에 반영
      </button>
    </div>
  );
}
