/**
 * 머리 줄 ‘모델 검증’ 링크 #b-review(목업 model.html 54 · 476 ~ 482줄 — BH-model-525). 누르면 모델 검증 패널.
 * 편집 중: ‘신청 전 풀 것 n’(= 막음 + 물리 반영 대기, 중립 색 — 편집 · 저장은 막지 않음) · ‘ · 경고 n’(동기화 경고 제외).
 * 잠긴 사본(결재 중 · 확정본 · 제출 사본 · 세션 잠금)은 ‘막음 n’ — 재검사 그 자체의 말.
 */
import type { MouseEvent } from 'react';
import { checkCounts } from './modelCheckPort';
import { reviewHead } from './checkView';
import type { ConfirmCtl } from './useConfirmCtl';

export function ReviewStat({ ctl }: { ctl: ConfirmCtl }) {
  const items = ctl.items;
  if (!items) return null;
  const locked = ctl.view.kind !== 'work' || !!ctl.lock;
  const { block } = checkCounts(items);
  const r = reviewHead(items);
  // TP3803-01: 개인정보 검사가 끝나기 전에는 0건이라고 말하지 않는다
  const wait = ctl.privacyWait ? ' — 개인정보 검사를 마치지 못했습니다' : '';
  const count = locked ? block : r.todo;
  const n = wait && !count ? '—' : count;
  const warn = locked ? items.length - block : r.warn;
  const label = locked
    ? `모델 검증 열기 — 막음 ${block}건 · 경고 ${warn}건`
    : `모델 검증 열기 — 신청 전 풀 것 ${r.todo}건(막는 항목 ${block} · 물리 반영 대기 ${r.sync}) · 경고 ${warn}건 · 편집과 저장은 막지 않습니다`;
  const title = locked
    ? '모델 검증 — 표준 · 이름/설명 · 구조 · 논리 · 물리 동기화'
    : `모델 검증 — 확정 신청 전에 풀 것 ${r.todo}건(막는 항목 ${block} · 물리 반영 대기 ${r.sync}). 편집 · 저장 · 이동은 막지 않고, 확정 신청 · 승인 때만 막습니다`;
  const open = (ev: MouseEvent) => {
    ev.preventDefault();
    ctl.open('check');
  };
  return (
    <a className="stat" href="#" id="b-review" aria-label={label + wait} title={title + wait} onClick={open}>
      <span className="dot-i" style={{ background: 'var(--fg-3)' }} />
      모델 검증 <span className="mc-w">{locked ? '막음' : '신청 전 풀 것'}</span> <b id="c-rev">{n}</b>
      <span className="mc-w" id="c-warn">
        {' '}
        · 경고 {warn}
      </span>
    </a>
  );
}
