/**
 * 결재함 › 확인 요청 탭(T-P4-106) — 목업 approvals.html drawAR(221 ~ 245줄). 행 BH-approvals-143 ~ 156.
 * - 목록: 목록 권한(admin.confirm · users · settings)이면 orgListAdminRequests(status all — 서버가 행마다 열람 판정), 아니면 orgListMyAdminRequests(나를 신청자 · 받는 사람으로 한 것).
 * - 버튼 · 문구: 서버의 canConfirm · deny만 읽는다. 처리 전에 목록을 다시 읽어 이미 처리된 요청을 막고(목업 decide), 서버 409 · 403도 같은 문구로.
 */
import { useState } from 'react';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import type { ApiClient, ApiResult, ClientError } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { failureSentence } from '../../session/failure';
import { useToast } from '../../shell/Toast';
import { FormDialog } from '../system/FormDialog';
import type { AdminRequest, AdminRequestPage } from '../settings/org/orgApi';
import { fmtAt } from './apprRules';
import {
  AR_ALREADY,
  AR_EMPTY,
  AR_NOTE,
  AR_RACE,
  arDaysLeft,
  arDenyText,
  arDoneText,
  arFailOf,
  arFieldRows,
  arListPerm,
  arPick,
  arPrecheck,
  arSorted,
  arStatusText,
  type ArKind,
} from './confirmRules';

export interface ArList {
  items: AdminRequest[];
  /** 목록 권한이 있을 때 서버가 센 ‘내가 확인할 수 있는 대기 수’ */
  waitMine?: number;
}
export class ArError extends Error {
  constructor(
    readonly status: number,
    readonly error: ClientError,
  ) {
    super(error.message);
  }
}
export const arKey = (who: string) => ['admin-requests', 'box', who] as const;

/**
 * 이 탭이 부르는 org operation — 계약 org.openapi.json 경로 · 메서드 그대로. 앱이 읽는 api-client 생성물에 org 조각이 아직 없어
 * settings/org/orgApi.ts와 같이 api.request로 부른다(F-1355 — 생성 타입 call로 바꿀 때 함께).
 */
export const AR_OPS = {
  orgListAdminRequests: { method: 'GET', url: '/api/v1/admin-requests' },
  orgListMyAdminRequests: { method: 'GET', url: '/api/v1/me/admin-requests' },
  orgConfirmAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/confirm' },
  orgRejectAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/reject' },
  orgWithdrawAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/withdraw' },
} as const;
type ArOp = keyof typeof AR_OPS;
type ArOpts = { path?: Record<string, string>; query?: Record<string, string | number>; body?: unknown; ifMatch?: number; signal?: AbortSignal };
const arCall = <T,>(api: ApiClient, id: ArOp, o: ArOpts = {}): Promise<ApiResult<T>> => api.request<T>(AR_OPS[id].method, AR_OPS[id].url, o);

/** 확인 요청 목록 — 박스 버튼 · 숫자 · 탭이 같이 쓴다 */
export function useArList(): UseQueryResult<ArList, ArError> {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const perm = arListPerm(me, today);
  return useQuery<ArList, ArError>({
    queryKey: [...arKey(me.id), perm],
    queryFn: async ({ signal }) => {
      if (perm) {
        const r = await arCall<AdminRequestPage>(api, 'orgListAdminRequests', { query: { status: 'all', limit: 200 }, signal });
        if (!r.ok) throw new ArError(r.status, r.error);
        return { items: r.data.items, waitMine: r.data.waitMine };
      }
      const r = await arCall<{ items: AdminRequest[] }>(api, 'orgListMyAdminRequests', { signal });
      if (!r.ok) throw new ArError(r.status, r.error);
      return { items: r.data.items };
    },
    staleTime: 0,
    retry: false,
  });
}

/** 거절 사유 창(목업 askReason — ‘거절 사유 *’, 비우고 확인하면 ‘거절 사유을(를) 적어 주세요’) */
function RejectAsk({ r, busy, onOk, onClose }: { r: AdminRequest; busy: boolean; onOk: (why: string) => void; onClose: () => void }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const ok = () => {
    if (busy) return;
    if (!v.trim()) {
      setErr('거절 사유을(를) 적어 주세요');
      document.getElementById('ar-q-in')?.focus();
      return;
    }
    onOk(v.trim());
  };
  return (
    <FormDialog
      id="ar-q"
      title={`${r.no} 거절`}
      focusId="ar-q-in"
      onClose={onClose}
      foot={
        <>
          <button className="btn" type="button" id="ar-q-no" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" type="button" id="ar-q-ok" onClick={ok} disabled={busy}>
            확인
          </button>
        </>
      }
    >
      <p className="caption muted u-mt-0">{r.title}</p>
      <label htmlFor="ar-q-in">
        거절 사유 <b>*</b>
      </label>
      <textarea
        className="input"
        id="ar-q-in"
        rows={3}
        maxLength={1000}
        aria-required="true"
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? 'ar-q-e' : undefined}
        value={v}
        onChange={(e) => setV(e.target.value)}
      />
      <div className="err" id="ar-q-e">
        {err}
      </div>
    </FormDialog>
  );
}

export function ConfirmBox({ q, ar, onPick }: { q: UseQueryResult<ArList, ArError>; ar: string | null; onPick: (id: string) => void }) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<AdminRequest | null>(null);

  if (q.isError && !q.data) {
    return (
      <div className="pad" id="arview">
        <div className="banner danger">
          <div className="grow">{failureSentence('확인 요청을 불러오지 않았습니다', q.error.error)}</div>
          <button className="btn sm" type="button" onClick={() => void q.refetch()}>
            다시 시도
          </button>
        </div>
      </div>
    );
  }
  const L = arSorted(q.data?.items ?? []);
  const r = arPick(L, ar);
  const reload = () => qc.invalidateQueries({ queryKey: arKey(me.id) });
  /** 처리 직전 목록을 다시 읽어 그 요청의 지금 모습 */
  const fresh = async (id: string): Promise<AdminRequest | undefined> => (await q.refetch()).data?.items.find((x) => x.id === id);

  const send = async (kind: ArKind, x: AdminRequest, why?: string) => {
    const res =
      kind === 'ok'
        ? await arCall(api, 'orgConfirmAdminRequest', { path: { id: x.id }, ifMatch: x.rev })
        : kind === 'no'
          ? await arCall(api, 'orgRejectAdminRequest', { path: { id: x.id }, ifMatch: x.rev, body: { why: why ?? '' } })
          : await arCall(api, 'orgWithdrawAdminRequest', { path: { id: x.id }, ifMatch: x.rev });
    if (res.ok) {
      toast(arDoneText(kind, x.no), kind === 'ok' ? 'success' : 'info');
      await reload();
      return;
    }
    const f = arFailOf(kind, res.status, res.error);
    toast(f.text, f.tone);
    if (f.reload) await reload();
  };
  const decide = async (kind: ArKind) => {
    if (!r || busy) return;
    setBusy(true);
    try {
      const x = await fresh(r.id);
      const pre = arPrecheck(kind, x, me.id);
      if (pre || !x) {
        toast(pre?.text ?? AR_ALREADY, pre?.tone ?? 'info');
        return;
      }
      if (kind === 'no') {
        setAsk(x);
        return;
      }
      await send(kind, x);
    } finally {
      setBusy(false);
    }
  };
  const onReject = async (why: string) => {
    const a = ask;
    if (!a || busy) return;
    setBusy(true);
    try {
      const x = await fresh(a.id);
      setAsk(null);
      if (!x || x.status !== 'wait') {
        toast(AR_RACE, 'info');
        return;
      }
      await send('no', x, why);
    } finally {
      setBusy(false);
    }
  };

  const deny = r ? arDenyText(r, me.id) : null;
  return (
    <div id="arview">
      <div className="ar-wrap">
        <div className="ar-list">
          <div className="caption muted u-mb-8">{AR_NOTE}</div>
          <table className="tbl flat" aria-busy={q.isFetching || undefined}>
            <thead>
              <tr>
                <th>번호</th>
                <th>내용</th>
                <th>신청</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody id="ar-rows">
              {L.length ? (
                L.map((x) => (
                  <tr
                    key={x.id}
                    className={`click${r && x.id === r.id ? ' sel' : ''}`}
                    data-ar={x.no}
                    tabIndex={0}
                    aria-selected={r ? x.id === r.id : false}
                    onClick={() => onPick(x.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onPick(x.id);
                      }
                    }}
                  >
                    <td className="mono">{x.no}</td>
                    <td>{x.title}</td>
                    <td>
                      {x.requesterName} · {fmtAt(x.createdAt)}
                    </td>
                    <td>{x.status === 'wait' ? <span className="badge b-warning">{arStatusText('wait')}</span> : <span className="badge">{arStatusText(x.status)}</span>}</td>
                  </tr>
                ))
              ) : q.isPending ? (
                <tr className="er none">
                  <td colSpan={4}>불러오는 중…</td>
                </tr>
              ) : (
                <tr className="er none">
                  <td colSpan={4}>{AR_EMPTY}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {r && (
          <div className="ar-detail" id="ar-detail" aria-label="관리 변경 상세">
            <h3 className="u-mt-0">
              {r.no} · {r.title}
            </h3>
            <dl className="kv">
              <dt>신청</dt>
              <dd>
                {r.requesterName} · {fmtAt(r.createdAt)}
              </dd>
              {r.target && (
                <>
                  <dt>받는 사람</dt>
                  <dd>
                    {r.targetName ?? r.target} <span className="mono faint">{r.target}</span>
                  </dd>
                </>
              )}
              <dt>사유</dt>
              <dd>{r.why}</dd>
              <dt>영향</dt>
              <dd>{r.impact || '—'}</dd>
              {r.decidedAt && (
                <>
                  <dt>처리</dt>
                  <dd>
                    {fmtAt(r.decidedAt)} {r.decidedByName ?? r.decidedBy ?? ''}
                    {r.rejectWhy ? ` · ${r.rejectWhy}` : ''}
                  </dd>
                </>
              )}
            </dl>
            <table className="tbl set-tbl u-mt-8">
              <thead>
                <tr>
                  <th>항목</th>
                  <th>지금</th>
                  <th>바뀐 뒤</th>
                </tr>
              </thead>
              <tbody>
                {arFieldRows(r).map((f) => (
                  <tr key={f.k}>
                    <td>{f.label}</td>
                    <td>{f.before}</td>
                    <td>
                      <b>{f.after}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.status === 'wait' && <div className="caption muted u-mt-8">{arDaysLeft(r.until, Date.now())}일 안에 확인하지 않으면 자동 취소됩니다.</div>}
            <div className="flex u-mt-12 u-gap-8">
              {r.status === 'wait' && r.requester === me.id && (
                <button className="btn" type="button" id="ar-wd" disabled={busy} onClick={() => void decide('wd')}>
                  확인 요청 취소
                </button>
              )}
              <span className="grow" />
              {r.status === 'wait' && r.canConfirm ? (
                <>
                  <button className="btn danger" type="button" id="ar-no" disabled={busy} onClick={() => void decide('no')}>
                    관리 변경 거절
                  </button>
                  <button className="btn primary" type="button" id="ar-ok" disabled={busy} onClick={() => void decide('ok')}>
                    확인하고 적용
                  </button>
                </>
              ) : (
                deny && <span className="caption muted">{deny}</span>
              )}
            </div>
          </div>
        )}
      </div>
      {ask && <RejectAsk r={ask} busy={busy} onOk={(why) => void onReject(why)} onClose={() => setAsk(null)} />}
    </div>
  );
}
