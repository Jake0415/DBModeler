// 논리 변경 대기 띠 #ban-sync(F-904 · BH-model-500 · 501 — 목업 model.html 109 · 2635 ~ 2644)
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { ModelCtx } from '../registry';
import { SyncPreviewDialog } from '../panel/W2Dialogs';
import { SYNC_NONE } from '../panel/w2More';
import { relState } from '../relations/relStore';
import { pendingText } from './physSync';

/** 처음 기준을 다시 요청해야 하면 논리 보기에도 표시한다 */
export const showSync = (ctx: ModelCtx): boolean => !!ctx.sync?.retryStart || (ctx.layout !== 'L' && !relState().sys && !!ctx.sync && !ctx.sync.taking && ctx.sync.list.length > 0);

/** 모델 검증 패널의 동기화 묶음 제목 */
export const syncSummary = (): HTMLElement | null => document.querySelector<HTMLElement>('#pn-check details[data-g="sync"] summary');

/** 묶음 제목을 기다리는 최대 시간 — 패널 항목(검증 결과)은 서버 판정을 받은 뒤 그려질 수 있다(G6 1회차 BH-model-501 실패) */
const SYNC_WAIT_MS = 5000;
const SYNC_STEP_MS = 50;

/**
 * 동기화 묶음 제목을 열고 초점(BH-model-500 · 501). 패널이 열리며 첫 항목에 초점을 준 뒤에 하고,
 * 묶음이 아직 그려지지 않았으면 그려질 때까지(최대 5초) 기다린다. 끝내 없으면 fallback(있으면)에 초점.
 */
export function focusSyncSummary(fallback?: () => HTMLElement | null): void {
  let waited = 0;
  // 기다리는 사이 사용자가 누르거나 키를 쳤으면(패널 · 띠 안이라도 — 예: 띠의 [물리에 반영], F-1265) 그 뒤 초점을 빼앗지 않는다
  let moved = false;
  const mark = () => {
    moved = true;
  };
  const stop = () => {
    document.removeEventListener('pointerdown', mark, true);
    document.removeEventListener('keydown', mark, true);
  };
  document.addEventListener('pointerdown', mark, true);
  document.addEventListener('keydown', mark, true);
  const step = () => {
    // 사용자가 다른 곳(패널 · 띠 밖)으로 초점을 옮겼어도 빼앗지 않는다
    const a = document.activeElement;
    if (moved || (a && a !== document.body && !a.closest('#pn-check, #ban-sync'))) return stop();
    const t = syncSummary();
    if (t) {
      stop();
      const d = t.closest('details');
      if (d) d.open = true;
      t.scrollIntoView?.({ block: 'start' });
      t.focus({ preventScroll: true });
      return;
    }
    waited += SYNC_STEP_MS;
    if (waited < SYNC_WAIT_MS) setTimeout(step, SYNC_STEP_MS);
    else {
      stop();
      fallback?.()?.focus();
    }
  };
  setTimeout(step, SYNC_STEP_MS);
}

export function SyncBanner({ ctx }: { ctx: ModelCtx }) {
  const s = ctx.sync!;
  const [prev, setPrev] = useState(false);
  if (s.retryStart) return (
    <div className="banner danger" role="alert" style={{ display: 'flex' }}>
      <div className="grow">물리 기준을 잡지 못했습니다</div>
      <button type="button" className="btn sm" onClick={s.retryStart}>다시 불러오기</button>
    </div>
  );
  const [b, rest] = pendingText(s.list);
  const view = () => {
    ctx.confirm?.open('check');
    // 패널이 열리며 첫 항목에 초점을 준 뒤 — 묶음이 늦게 그려지면 그려질 때까지
    focusSyncSummary();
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
      {/* T-P5-406 · BH-model-559 · 560: 반영 미리보기 창(보기는 전체 — [반영]은 권한대로) */}
      <button type="button" className="btn sm" id="sync-prev" onClick={() => (s.list.length ? setPrev(true) : ctx.actions.toast(SYNC_NONE, 'info'))}>
        반영 미리보기
      </button>
      {prev && createPortal(<SyncPreviewDialog ctx={ctx} onClose={() => setPrev(false)} />, document.body)}
      <button type="button" className={`btn sm${s.why ? ' disabled' : ''}`} id="sync-go" title={s.why ?? undefined} aria-disabled={s.why ? true : undefined} onClick={() => (s.why ? ctx.actions.toast(s.why, 'info') : s.apply())}>
        물리에 반영
      </button>
    </div>
  );
}
