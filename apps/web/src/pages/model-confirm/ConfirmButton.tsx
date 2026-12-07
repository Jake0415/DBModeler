/**
 * 머리 [확정 신청] 자리(목업 model.html #confirm-btn 45줄 · 473 ~ 497 · 2821 ~ 2860줄) — 상태는 confirmRules.buttonView 하나.
 * 숨김(역할 없음 F-014 · 검토 중 남 · 열 수 없음) · 흐리게 + 이유(aria-disabled + 툴팁 + 누르면 같은 문구 토스트) · ‘확정 신청 <차단 n>’(검증 패널) ·
 * ‘확정 신청’(PN-38) · [회수](회수 창) · [v<n> 작업 버전 열기](작업본 주소) · [v<n+1> 작업 시작](계약 없음 — 흐리게 ‘준비 중’).
 * ⋯ 메뉴의 ‘v<기준> 확정본 보기’(BH-model-045 — 확정 문서가 있고 docId가 보일 때만, F-449)는 ConfirmMoreItems.
 * ‘v<기준> 확정본과 비교’(043)는 비교 수 계산이 계약에 없어 그리지 않는다.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useToast } from '../../shell/Toast';
import { buttonView } from './confirmRules';
import type { ConfirmCtl } from './useConfirmCtl';
import { WithdrawDialog } from './WithdrawDialog';

export function ConfirmButton({ ctl }: { ctl: ConfirmCtl }) {
  const toast = useToast();
  const [wd, setWd] = useState(false);
  const h = ctl.host;
  const v = buttonView({
    access: ctl.access,
    demo: !!h.demo,
    entityCount: h.entityCount,
    save: h.save,
    flowbandPrimary: h.flowbandPrimary,
    cur: ctl.cur,
    view: ctl.view,
    reviewMine: ctl.reviewDoc ? ctl.reviewDoc.req === ctl.me.id : null,
    block: ctl.block,
  });
  if (v.kind === 'hidden') return null;
  if (v.action === 'work' && v.href)
    return (
      <Link className="btn" id="confirm-btn" to={v.href}>
        {v.label}
      </Link>
    );
  const onClick = () => {
    if (v.dim) return toast(v.dim, 'info');
    if (v.action === 'check' || v.action === 'confirm') ctl.open(v.action);
    else if (v.action === 'withdraw') setWd(true);
  };
  const docId = ctl.view.kind === 'review' ? ctl.view.docId : null;
  return (
    <>
      <button
        type="button"
        id="confirm-btn"
        className={`btn${v.primary ? ' primary' : ''}${v.dim ? ' disabled has-tip' : ''}`}
        aria-disabled={v.dim ? 'true' : undefined}
        aria-label={v.ariaLabel}
        title={v.title || undefined}
        data-tip={v.dim ?? undefined}
        onClick={onClick}
      >
        {v.label}
        {v.badge ? <span className="cb-n">{v.badge}</span> : null}
      </button>
      {wd && docId && <WithdrawDialog ctl={ctl} docId={docId} onClose={() => setWd(false)} />}
    </>
  );
}

/** ⋯ 메뉴 항목 — ‘v<기준> 확정본 보기’(목업 2812줄). 기준 = 지금 버전의 baseVer, 없으면 마지막 확정 버전 */
export function ConfirmMoreItems({ ctl }: { ctl: ConfirmCtl }) {
  const L = ctl.versions;
  if (!L || ctl.host.snap !== null) return null;
  const base = ctl.cur?.state === 'edit' ? (ctl.cur.baseVer ?? L.latestConfirmed) : null;
  const b = base ? L.items.find((x) => x.ver === base && x.state === 'confirmed') : undefined;
  if (!b?.docId) return null;
  return (
    <Link className="mi" role="menuitem" to={`/model?area=${encodeURIComponent(ctl.host.areaId)}&snap=${encodeURIComponent(b.docId)}`}>
      v{base} 확정본 보기
    </Link>
  );
}
