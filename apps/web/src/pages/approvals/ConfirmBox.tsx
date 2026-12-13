/**
 * 결재함 › 확인 요청 탭(T-P4-106) — 목업 approvals.html drawAR(221 ~ 245줄). 행 BH-approvals-143 ~ 156.
 * - 목록: 목록 권한(admin.confirm · users · settings)이면 orgListAdminRequests(status all — 서버가 행마다 열람 판정), 아니면 orgListMyAdminRequests(나를 신청자 · 받는 사람으로 한 것).
 * - 버튼 · 문구: 서버의 canConfirm · deny만 읽는다. 처리 전에 목록을 다시 읽어 이미 처리된 요청을 막고(목업 decide), 서버 409 · 403도 같은 문구로.
 */
import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ApiClient, ApiResult, ClientError } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { failureSentence } from '../../session/failure';
import { useToast } from '../../shell/Toast';
import { FormDialog } from '../system/FormDialog';
import { useSystems } from '../system/useCatalog';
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
  arLinkState,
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
  /** 다음 쪽 커서(목록 권한 — orgListAdminRequests). /me 목록은 한 번에 다 온다(null) */
  nextCursor?: string | null;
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
  orgGetAdminRequest: { method: 'GET', url: '/api/v1/admin-requests/{id}' },
  orgListMyAdminRequests: { method: 'GET', url: '/api/v1/me/admin-requests' },
  orgConfirmAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/confirm' },
  orgRejectAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/reject' },
  orgWithdrawAdminRequest: { method: 'POST', url: '/api/v1/admin-requests/{id}/withdraw' },
  /** 내 이름 · 부서 수정 요청(profile) 취소 — 세션 사용자 자신(settings · users 없이). requestId + If-Match(rev) */
  orgWithdrawMyProfileRequest: { method: 'POST', url: '/api/v1/me/profile-request/withdraw' },
} as const;
type ArOp = keyof typeof AR_OPS;
type ArOpts = { path?: Record<string, string>; query?: Record<string, string | number>; body?: unknown; ifMatch?: number; signal?: AbortSignal };
const arCall = <T,>(api: ApiClient, id: ArOp, o: ArOpts = {}): Promise<ApiResult<T>> => api.request<T>(AR_OPS[id].method, AR_OPS[id].url, o);

const AR_LIMIT = 200;
export type ArListQuery = UseInfiniteQueryResult<ArList, ArError>;
/**
 * 확인 요청 목록 — 박스 버튼 · 숫자 · 탭이 같이 쓴다. 목록 권한이면 커서로 이어 읽는다(TP4106-03 — [더 보기] = fetchNextPage).
 * 다시 읽기(refetch)는 읽은 쪽을 모두 다시 읽어, 처리 직전 다시 읽기가 둘째 쪽 이후 요청도 본다.
 */
export function useArList(): ArListQuery {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const perm = arListPerm(me, today);
  return useInfiniteQuery<ArList, ArError, ArList, readonly unknown[], string | null>({
    queryKey: [...arKey(me.id), perm],
    initialPageParam: null,
    queryFn: async ({ signal, pageParam }) => {
      if (perm) {
        const query: Record<string, string | number> = { status: 'all', limit: AR_LIMIT };
        if (pageParam) query.cursor = pageParam;
        const r = await arCall<AdminRequestPage>(api, 'orgListAdminRequests', { query, signal });
        if (!r.ok) throw new ArError(r.status, r.error);
        return { items: r.data.items, waitMine: r.data.waitMine, nextCursor: r.data.nextCursor };
      }
      const r = await arCall<{ items: AdminRequest[] }>(api, 'orgListMyAdminRequests', { signal });
      if (!r.ok) throw new ArError(r.status, r.error);
      return { items: r.data.items, nextCursor: null };
    },
    getNextPageParam: (last) => last.nextCursor ?? null,
    select: (d: InfiniteData<ArList, string | null>): ArList => {
      const seen = new Set<string>();
      const items = d.pages.flatMap((p) => p.items).filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
      return { items, waitMine: d.pages[0]?.waitMine, nextCursor: d.pages[d.pages.length - 1]?.nextCursor ?? null };
    },
    staleTime: 0,
    retry: false,
  });
}

/** 주소 ar=가 읽은 쪽 밖일 때 그 요청 하나(목록 권한 — orgGetAdminRequest). 없음 · 볼 수 없음(404) = null → 첫 요청(목업 223줄) */
async function getOne(api: ApiClient, id: string, signal?: AbortSignal): Promise<AdminRequest | null> {
  const r = await arCall<AdminRequest>(api, 'orgGetAdminRequest', { path: { id }, signal });
  if (r.ok) return r.data;
  if (r.status === 404 || r.status === 400) return null; // 400 = id 모양이 아님(번호 AR-… 등) — 없음과 같게
  throw new ArError(r.status, r.error);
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

export function ConfirmBox({ q, ar, onPick }: { q: ArListQuery; ar: string | null; onPick: (id: string) => void }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<AdminRequest | null>(null);
  const perm = arListPerm(me, today);
  const loaded = q.data?.items ?? [];
  const inList = !!ar && loaded.some((x) => x.id === ar || x.no === ar);
  /**
   * ar=가 읽은 쪽 밖(목록 권한 · 목록 첫 쪽을 읽은 뒤) — 상세 API로 그 요청(TP4106-03).
   * 목록 캐시가 있는지만 본다 — 목록 쿼리의 성공 여부(q.isSuccess)는 다음 쪽 · 다시 읽기 실패로 꺼지므로 묶지 않는다(TP4106-R02).
   */
  const listRead = q.data !== undefined;
  const farOn = perm && !!ar && listRead && !inList;
  const oneQ = useQuery<AdminRequest | null, ArError>({
    queryKey: [...arKey(me.id), 'one', ar],
    enabled: farOn,
    queryFn: ({ signal }) => getOne(api, ar!, signal),
    staleTime: 0,
    retry: false,
  });
  /** 담당 시스템 · 모델 확정 최종 승인 대상의 표시 이름(목업 sysNames — 못 찾거나 못 읽으면 코드, TP4106-06) */
  const sysQ = useSystems(true, { passive: true });
  const sysName = (c: string) => sysQ.data?.find((s) => s.code === c)?.name;

  if (q.isError && !q.data) {
    return (
      <div className="pad scroll" id="arview">
        <div className="banner danger">
          <div className="grow">{failureSentence('확인 요청을 불러오지 않았습니다', q.error.error)}</div>
          <button className="btn sm" type="button" onClick={() => void q.refetch()}>
            다시 시도
          </button>
        </div>
      </div>
    );
  }
  const L = arSorted(loaded);
  const far = !inList && oneQ.data ? oneQ.data : null;
  /**
   * 링크 대상(ar=) 확인 상태 — 목록 조회 상태와 따로(TP4106-R02). 찾음 · 없음(404 → null)이 확정되기 전(pending · error)에는
   * 첫 요청을 대신 보이지 않는다 — 그 사이 [확인]이 첫 요청을 처리하지 않게(BH-approvals-145). 없음이 확정된 뒤에만 첫 요청(목업 223줄).
   */
  const link = arLinkState({ ar, inList, listRead, perm, one: farOn ? oneQ.data : undefined, oneFailed: farOn && oneQ.isError });
  /** 대기 표시는 목록 첫 쪽을 읽은 뒤에만(그 전에는 목록 자리의 ‘불러오는 중…’) */
  const farWait = link === 'pending' && listRead;
  const farErr = link === 'error' ? oneQ.error : null;
  const r = link === 'pending' || link === 'error' ? null : (far ?? arPick(L, ar));
  const reload = () => qc.invalidateQueries({ queryKey: arKey(me.id) });
  /**
   * 처리 직전 그 요청의 지금 모습 — 읽은 목록에 있으면 목록(읽은 쪽 모두)을 다시, 쪽 밖(ar=로 연 요청)이면 상세 API로.
   * 다시 읽기가 실패하면 처리하지 않고 조회 오류를 보인다(TP4106-05 — 캐시된 옛 모습으로 진행하지 않음). ok=false면 이미 알렸다.
   */
  const fresh = async (id: string): Promise<{ ok: true; x: AdminRequest | undefined } | { ok: false }> => {
    const fail = (e: ClientError) => {
      toast(failureSentence('확인 요청을 불러오지 않았습니다', e), 'danger');
      return { ok: false as const };
    };
    if (far && far.id === id) {
      try {
        return { ok: true, x: (await getOne(api, id)) ?? undefined };
      } catch (e) {
        return fail((e as ArError).error);
      }
    }
    const res = await q.refetch();
    if (res.isError) return fail(res.error.error);
    return { ok: true, x: res.data?.items.find((x) => x.id === id) };
  };

  const send = async (kind: ArKind, x: AdminRequest, why?: string) => {
    const profile = kind === 'wd' && x.kind === 'profile';
    const res =
      kind === 'ok'
        ? await arCall(api, 'orgConfirmAdminRequest', { path: { id: x.id }, ifMatch: x.rev })
        : kind === 'no'
          ? await arCall(api, 'orgRejectAdminRequest', { path: { id: x.id }, ifMatch: x.rev, body: { why: why ?? '' } })
          : profile
            ? await arCall(api, 'orgWithdrawMyProfileRequest', { query: { requestId: x.id }, ifMatch: x.rev })
            : await arCall(api, 'orgWithdrawAdminRequest', { path: { id: x.id }, ifMatch: x.rev });
    if (res.ok) {
      toast(arDoneText(kind, x.no), kind === 'ok' ? 'success' : 'info');
      await reload();
      return;
    }
    const f = arFailOf(kind, res.status, res.error, { profile });
    toast(f.text, f.tone);
    if (f.reload) await reload();
  };
  const decide = async (kind: ArKind) => {
    if (!r || busy) return;
    setBusy(true);
    try {
      const got = await fresh(r.id);
      if (!got.ok) return;
      const x = got.x;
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
      const got = await fresh(a.id);
      setAsk(null);
      if (!got.ok) return;
      const x = got.x;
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
    <div id="arview" className="scroll">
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
          {q.hasNextPage && (
            <div className="u-mt-8 u-tc">
              {/* 처리 중(처리 직전 다시 읽기 포함)에는 막는다 — 다음 쪽 읽기가 같은 쿼리의 다시 읽기를 취소해 옛 행으로 보내지 않게(TP4106-R03) */}
              <button
                type="button"
                className="btn sm"
                id="ar-more"
                disabled={q.isFetchingNextPage || busy}
                onClick={() => {
                  if (!busy) void q.fetchNextPage();
                }}
              >
                더 보기
              </button>
            </div>
          )}
        </div>
        {farWait && (
          <div className="ar-detail" id="ar-detail" aria-label="관리 변경 상세" aria-busy="true">
            <span className="caption muted">불러오는 중…</span>
          </div>
        )}
        {farErr && (
          <div className="ar-detail" id="ar-detail" aria-label="관리 변경 상세">
            <div className="banner danger">
              <div className="grow">{failureSentence('확인 요청을 불러오지 않았습니다', farErr.error)}</div>
              <button className="btn sm" type="button" onClick={() => void oneQ.refetch()}>
                다시 시도
              </button>
            </div>
          </div>
        )}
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
                {arFieldRows(r, sysName).map((f) => (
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
