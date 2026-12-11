/**
 * 머리 [확정 신청] 자리(목업 model.html #confirm-btn 45줄 · 473 ~ 497 · 2821 ~ 2860줄) — 상태는 confirmRules.buttonView 하나.
 * 숨김(역할 없음 F-014 · 검토 중 남 · 열 수 없음) · 흐리게 + 이유(aria-disabled + 툴팁 + 누르면 같은 문구 토스트) · ‘확정 신청 <차단 n>’(검증 패널) ·
 * ‘확정 신청’(PN-38) · [회수](회수 창) · [v<n> 작업 버전 열기](작업본 주소) ·
 * [v<n+1> 작업 시작](D-070 1 — modelVersionsStartNext(Idempotency-Key) → 결과 알림 → 그 영역 작업본 주소로, 목업 model.html 2857 ~ 2865. 누르는 중에는 다시 보내지 않음).
 *   옮기기 전에 그 영역 조회(areasGet) 캐시를 다시 읽는다 — 화면은 그 version.ver로 공동 편집 세션을 열기 때문(TPG6F10-R1-02). 409 stale도 최신 버전으로 옮긴다(R1-03).
 * ⋯ 메뉴의 ‘v<기준> 확정본 보기’(BH-model-045 — 확정 문서가 있고 docId가 보일 때만, F-449)는 ConfirmMoreItems.
 * ‘v<기준> 확정본과 비교’(043)도 ConfirmMoreItems — 기준 사본과 지금 작업본을 rules modelDiffCount로 센다(baseCompare).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { useApi, useToday } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { useToast } from '../../shell/Toast';
import { areaKey } from '../ddl/AreaHead';
import { baseCompare, comparableSnapshot, itemsOfBody } from './baseCompare';
import { buttonView, editAccess, nextOutcome } from './confirmRules';
import { getSnapshot } from './modelVersionsPort';
import type { ConfirmCtl } from './useConfirmCtl';
import { WithdrawDialog, type WithdrawTarget } from './WithdrawDialog';

export function ConfirmButton({ ctl }: { ctl: ConfirmCtl }) {
  const toast = useToast();
  // TP2603-01: 회수 창은 연 시점의 대상(영역 · 문서 · rev)을 쥔다. 영역이 바뀌면 닫는다
  const [wd, setWd] = useState<WithdrawTarget | null>(null);
  const h = ctl.host;
  useEffect(() => setWd(null), [h.areaId]);
  const api = useApi();
  const today = useToday();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const idem = useIdempotency();
  // 누르는 중(응답 전) 두 번째 클릭은 보내지 않는다 — 상태(다시 그리기 전)와 ref(같은 틱의 연속 클릭) 둘 다
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const edit = useMemo(() => editAccess(ctl.me, h.systemCode, today), [ctl.me, h.systemCode, today]);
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
    lockKey: h.lockKey ?? null,
    edit,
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
  const startNext = async (areaId: string, ver: number) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const r = await api.call('modelVersionsStartNext', { path: { areaId, ver }, headers: { 'Idempotency-Key': idem.key(`next:${areaId}:${ver}`) } });
      const out = nextOutcome(r, ver);
      idem.settle(out.ok || out.settled ? { ok: true, status: 200 } : { ok: false, status: 0 });
      if (out.ok || !out.quiet) toast(out.text, out.type); // quiet = 행위자 거절(셸이 안내)
      if (out.ok || out.refetch) await ctl.refresh();
      if (out.go) {
        // 영역 조회의 version(세션을 열 버전)을 새로 받은 뒤 옮긴다 — 옛 확정 버전 캐시로 세션을 열지 않게.
        // F-747: 다시 읽기 실패를 삼키지 않는다 — 알리고 옮기지 않는다(옛 버전 세션으로 열리지 않게 · 버튼으로 다시 시도)
        const fresh = await qc.refetchQueries({ queryKey: areaKey(areaId), type: 'all' }, { throwOnError: true }).then(
          () => true,
          () => false,
        );
        if (!fresh) return void toast('업무 영역 정보를 다시 읽지 못해 작업 버전을 열지 못했습니다 — 잠시 뒤 다시 누르세요', 'danger');
        navigate(`/model?area=${encodeURIComponent(areaId)}`);
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const onClick = () => {
    if (v.dim) return toast(v.dim, 'info');
    if (v.action === 'next' && v.ver !== undefined) return void startNext(h.areaId, v.ver);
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
        aria-busy={busy ? 'true' : undefined}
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

/**
 * ⋯ 메뉴 항목 — ‘v<기준> 확정본과 비교’(BH-model-043 · 목업 2809 ~ 2813줄) · ‘v<기준> 확정본 보기’(목업 2814줄). 기준 = 지금 버전의 baseVer, 없으면 마지막 확정 버전.
 * 비교는 누를 때 기준 사본(modelVersionsGetSnapshot)을 읽어 지금 작업본과 센다(baseCompare) — 기준이 없으면(첫 버전) 항목도 없다(BH-model-044).
 */
export function ConfirmMoreItems({ ctl, close }: { ctl: ConfirmCtl; close?: () => void }) {
  const api = useApi();
  const toast = useToast();
  const L = ctl.versions;
  if (!L || ctl.host.snap !== null) return null;
  const base = ctl.cur?.state === 'edit' ? (ctl.cur.baseVer ?? L.latestConfirmed) : null;
  const b = base ? L.items.find((x) => x.ver === base && x.state === 'confirmed') : undefined;
  if (!b || !base) return null;
  const { areaId, items } = ctl.host;
  const compare = async () => {
    close?.();
    const cur = items;
    const r = cur ? await getSnapshot(api, areaId, base, { snapshotId: b.snapshot?.id ?? null }) : null;
    if (!cur || !r?.ok || !comparableSnapshot(r.data)) return void toast(`v${base} 확정본을 읽을 수 없습니다`, 'info');
    const { text, changed } = baseCompare(base, itemsOfBody(r.data.body), cur);
    const openCmp = ctl.host.onCompareBase;
    toast(text, 'info', changed && openCmp ? [{ label: '시점 비교 열기', fn: openCmp }] : undefined);
  };
  return (
    <>
      {items && (
        <button type="button" className="mi" role="menuitem" id="mi-compare" onClick={() => void compare()}>
          v{base} 확정본과 비교
        </button>
      )}
      {b.docId && (
        <Link className="mi" role="menuitem" to={`/model?area=${encodeURIComponent(areaId)}&snap=${encodeURIComponent(b.docId)}`}>
          v{base} 확정본 보기
        </Link>
      )}
    </>
  );
}
