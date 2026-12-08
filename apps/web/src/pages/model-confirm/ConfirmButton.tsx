/**
 * 머리 [확정 신청] 자리(목업 model.html #confirm-btn 45줄 · 473 ~ 497 · 2821 ~ 2860줄) — 상태는 confirmRules.buttonView 하나.
 * 숨김(역할 없음 F-014 · 검토 중 남 · 열 수 없음) · 흐리게 + 이유(aria-disabled + 툴팁 + 누르면 같은 문구 토스트) · ‘확정 신청 <차단 n>’(검증 패널) ·
 * ‘확정 신청’(PN-38) · [회수](회수 창) · [v<n> 작업 버전 열기](작업본 주소) · [v<n+1> 작업 시작](계약 없음 — 흐리게 ‘준비 중’).
 * ⋯ 메뉴의 ‘v<기준> 확정본 보기’(BH-model-045 — 확정 문서가 있고 docId가 보일 때만, F-449)는 ConfirmMoreItems.
 * ‘v<기준> 확정본과 비교’(043)는 비교 수 계산이 계약에 없어 그리지 않는다.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useToast } from '../../shell/Toast';
import { buttonView } from './confirmRules';
import type { ConfirmCtl } from './useConfirmCtl';
import { WithdrawDialog, type WithdrawTarget } from './WithdrawDialog';

export function ConfirmButton({ ctl }: { ctl: ConfirmCtl }) {
  const toast = useToast();
  // TP2603-01: 회수 창은 연 시점의 대상(영역 · 문서 · rev)을 쥔다. 영역이 바뀌면 닫는다
  const [wd, setWd] = useState<WithdrawTarget | null>(null);
  const h = ctl.host;
  useEffect(() => setWd(null), [h.areaId]);
  const v = buttonView({
    access: ctl.access,
    demo: !!h.demo,
    entityCount: h.entityCount,
    save: h.save,
    flowbandPrimary: h.flowbandPrimary,
    cur: ctl.cur,
    view: ctl.view,
    // 다른 문서의 이전 값(다시 읽기 중)으로 판정하지 않는다
    reviewMine: ctl.reviewDoc && ctl.view.kind === 'review' && ctl.reviewDoc.id === ctl.view.docId ? ctl.reviewDoc.req === ctl.me.id : null,
    block: ctl.block,
    lock: ctl.lock,
  });
  // 회수 창은 연 시점의 대상을 쥐므로 버튼 상태(다시 읽기 · 숨김)와 상관없이 그린다
  const dialog = wd && wd.areaId === h.areaId ? <WithdrawDialog target={wd} onClose={() => setWd(null)} /> : null;
  if (v.kind === 'hidden') return dialog;
  if (v.action === 'work' && v.href)
    return (
      <Link className="btn" id="confirm-btn" to={v.href}>
        {v.label}
      </Link>
    );
  const onClick = () => {
    if (v.dim) return toast(v.dim, 'info');
    if (v.action === 'check' || v.action === 'confirm') ctl.open(v.action);
    else if (v.action === 'withdraw') {
      const id = ctl.view.kind === 'review' ? ctl.view.docId : null;
      if (id && ctl.reviewDoc?.id === id) setWd({ areaId: h.areaId, docId: id, rev: ctl.reviewDoc.rev });
    }
  };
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
      {dialog}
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
