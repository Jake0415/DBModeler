/**
 * PN-38 모델 확정 신청(목업 model.html #pn-confirm 162 ~ 184 · fillConfirm 511 ~ 526 · cf-go 1504 ~ 1525줄 — BH-model-350 ~ 364 · 467 · 502 · 535).
 * - 부제 ‘<시스템> › <영역> · v<n>’ · 준수율 · 예외 · 확정본 대비(계약에 없음 — host.stats가 있으면, 없으면 ‘—’, 확정본이 없으면 엔터티 수)
 * - 결재선 ‘DA 승인(필수)’ + 시스템 설정(catalogGetSystem finalModel)이면 ‘최종 승인 (기관 담당자)’ · 참조자는 후보 조회가 계약에 없어 ‘없음’ + 버튼 흐리게(353 · 354)
 * - 연결된 용어 신청(351)은 계약에 없어 그리지 않는다
 * - [확정 신청] = 제출 직전 검사(보류 → 차단 → 권한, 그사이 저장은 서버 expectedSeq) → modelVersionsSubmit(Idempotency-Key — 결과 모르면 같은 키, F-318)
 *   작업 완료 표시를 묻지 않는다(535). 서버가 고정 · 재검사 · 사본 · 해시를 문서에 남긴다(467 · 502).
 */
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApi } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { preSubmit, submitOutcome, submitTarget } from './confirmRules';
import { submitVersion } from './modelVersionsPort';
import { useRequestToken } from './requestToken';
import { versionsKey, type ConfirmCtl } from './useConfirmCtl';

type Problem = { text: string; action: 'check' | 'reload' } | null;

export function ConfirmPanel({ ctl }: { ctl: ConfirmCtl }) {
  const api = useApi();
  const toast = useToast();
  const idem = useIdempotency();
  const qc = useQueryClient();
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const h = ctl.host;
  const base = ctl.cur?.baseVer ?? ctl.versions?.latestConfirmed ?? null;
  const ex = h.stats?.ex;
  // TP2603-01 · R1-01: 요청마다 토큰 — 대상(영역 · 작업 버전)이 바뀌거나 패널을 닫거나 사라지면 무효화(보낸 신청은 끊지 않는다 — R2-01)
  const token = useRequestToken();
  const targetKey = `${h.areaId}|${h.ver}`;
  const { cancel } = token;
  useEffect(() => {
    cancel();
    setWhy('');
    setProblem(null);
    setBusy(false);
  }, [targetKey, cancel]);
  /** 무효화된 신청 — 응답을 받은 뒤 그 영역 버전 목록만 다시 읽는다(화면 효과 없음, R2-01) */
  const settleStale = (areaId: string) => void qc.invalidateQueries({ queryKey: versionsKey(areaId), refetchType: 'all' });
  const close = () => {
    token.cancel();
    ctl.open(null);
    document.getElementById('confirm-btn')?.focus();
  };
  const go = async () => {
    if (busy || !why.trim()) return;
    const pre = preSubmit({ hold: ctl.hold, block: ctl.block, access: ctl.access, lock: ctl.lock });
    if (!pre.ok) {
      toast(pre.text, 'danger');
      if (pre.open) setProblem({ text: pre.text, action: 'check' });
      return;
    }
    // TP2603-02: 경로 · expectedRev · expectedSeq가 같은 작업 버전에서 온 값일 때만 보낸다
    const t = submitTarget(h, ctl.cur);
    if (!t.ok) {
      toast(t.text, 'danger');
      await ctl.refresh();
      return;
    }
    const ticket = token.start();
    // TP2603x-02: 422 항목을 묶을 제출 시점 문서 리비전
    const rev = h.items;
    const body = { expectedRev: t.expectedRev, expectedSeq: t.expectedSeq, title: `${h.systemName} › ${h.areaName} v${t.ver} 확정`, why: why.trim() };
    setBusy(true);
    setProblem(null);
    try {
      // R2-01: 보낸 신청은 끊지 않는다 — 응답(성공 · 실패 · 예외)을 받은 뒤에만 다시 읽는다
      let r: Awaited<ReturnType<typeof submitVersion>>;
      try {
        r = await submitVersion(api, t.areaId, t.ver, body, idem.key(JSON.stringify(body)));
      } catch (e) {
        if (!ticket.current()) return settleStale(t.areaId);
        throw e;
      }
      // 무효화된 요청(닫음 · 대상 바뀜 · A → B → A 포함)은 화면에 반영하지 않는다
      if (!ticket.current()) return settleStale(t.areaId);
      const out = submitOutcome(r);
      if (out.kind === 'ok') {
        idem.settle(r);
        toast(out.text, 'info');
        ctl.setServerItems(null);
        ctl.open(null);
        await ctl.refresh();
        return;
      }
      // 결과를 모르면(네트워크 · 5xx) 같은 키를 들고 있는다
      if (out.settled) idem.settle({ ok: true, status: 200 });
      toast(out.text, 'danger');
      if (out.items) ctl.setServerItems(out.items, rev);
      if (out.action) setProblem({ text: out.text, action: out.action });
      if (out.refetch) await ctl.refresh();
    } finally {
      if (ticket.current()) setBusy(false);
    }
  };
  const onProblem = () => {
    if (problem?.action === 'check') ctl.open('check');
    else if (h.onReload) h.onReload();
    else window.location.reload();
  };
  return (
    <aside className="rpanel wide open" id="pn-confirm" aria-labelledby="cf-t">
      <div className="rp-head">
        <div className="t">
          <h2 id="cf-t">모델 확정 신청</h2>
          <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="rp-sub" id="cf-sub">
          {h.systemName} › {h.areaName} · v{h.ver}
        </div>
      </div>
      <div className="rp-body">
        <div className="mline">
          <span>
            <b id="cf-rate">{h.stats?.rate != null ? `${h.stats.rate}%` : '—'}</b>준수율
          </span>
          <span>
            <b id="cf-exc">{ex ? ex.length : '—'}</b>예외
          </span>
          <span>
            <b id="cf-diff">{h.stats?.diff ?? (base ? '—' : `엔터티 ${h.entityCount}`)}</b>
            <span id="cf-base">{base ? `v${base} 확정본 대비` : '확정본 대비'}</span>
          </span>
        </div>
        <div className="section-t">
          표준 예외 <span className="badge b-violet">{ex ? ex.length : '—'}</span>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>항목</th>
              <th>사유</th>
            </tr>
          </thead>
          <tbody id="cf-ex">
            {ex?.length ? (
              ex.map((x) => (
                <tr key={x.item}>
                  <td>
                    {x.item} <span className="mono faint">{x.phys}</span>
                  </td>
                  <td className="wrap">{x.why || '—'}</td>
                </tr>
              ))
            ) : (
              <tr className="er">
                <td colSpan={2} className="caption muted">
                  {ex ? '예외 없음' : '—'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="field u-mt-12">
          <label htmlFor="cf-why">신청 사유 *</label>
          <textarea className="input" id="cf-why" rows={2} placeholder="예: 산출물 관리 테이블 추가에 따른 확정" value={why} onChange={(e) => setWhy(e.target.value)} />
        </div>
        <div className="section-t">결재선</div>
        <div className="approval-line">
          <div className="al-step">
            <span className="pt" />
            <div>
              <b>DA 승인</b> <span className="caption faint">필수</span>
            </div>
          </div>
          {ctl.finalModel && (
            <div className="al-step" id="cf-final">
              <span className="pt" />
              <div>
                <b>최종 승인 (기관 담당자)</b> <span className="caption faint">시스템 설정 사용 중</span>
              </div>
            </div>
          )}
        </div>
        <div className="flex u-mt-8 u-gap-4 cf-ccrow">
          <span className="caption muted">참조</span>
          <span id="cf-ccl" className="flex u-gap-4">
            없음
          </span>
          <button type="button" className="btn ghost sm disabled" id="cf-cc-add" aria-disabled="true" title="참조자 고르기는 준비 중입니다" onClick={() => toast('참조자 고르기는 준비 중입니다', 'info')}>
            <Icon name="plus" />
            참조자
          </button>
        </div>
        <div className="banner u-mt-12">
          <Icon name="info" />
          <div>
            신청하면 이 업무 영역은 <b>검토 중</b>이 되어 <b>접속 중인 모든 사람</b>에게 조회 전용으로 바뀝니다. 회수하면 다시 편집할 수 있습니다.
          </div>
        </div>
        {ctl.lock && (
          <div className="banner danger" id="cf-lock" role="alert">
            {ctl.lock}
          </div>
        )}
        {problem && (
          <div className="banner danger u-mt-12" role="alert">
            <Icon name="err" />
            <div className="grow">{problem.text}</div>
            <button type="button" className="btn sm" onClick={onProblem}>
              {problem.action === 'check' ? '모델 검증 열기' : '새로고침'}
            </button>
          </div>
        )}
      </div>
      <div className="rp-foot">
        <span className="grow" />
        <button type="button" className="btn" onClick={close}>
          취소
        </button>
        <button type="button" className="btn primary" id="cf-go" disabled={!why.trim() || busy || !!ctl.lock} aria-busy={busy || undefined} onClick={() => void go()}>
          확정 신청
        </button>
      </div>
    </aside>
  );
}
