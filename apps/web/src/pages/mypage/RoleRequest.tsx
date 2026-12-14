/**
 * 역할 변경 요청(T-P4-203 · F-1260 화면 몫) — 목업 mypage.html 46 · 47(행) · 118 ~ 123(창) · 187 ~ 210줄.
 * - 고를 수 있는 값 · 대기 중인 요청 = orgGetMyRoleRequest(서버가 rules roleChangeOptions로 — 조회 범위 밖 시스템은 없음, D-144 ③)
 * - 403 화면(?req=<역할>&what=<화면>) · 모델 화면(?req=sys&sys=<시스템>)에서 오면 rules roleChangePrefill로 창을 열고 미리 채운다(BH-mypage-021 · 022).
 *   미리 채운 값이 선택지에 없는 시스템 코드(조회 범위가 담당인 사람)면 그 값을 선택지에 더해 고른 채로 보인다. 한 번 열면 다시 열지 않는다.
 * - [요청]은 사유가 비면(공백만 포함) 흐리게 + ‘사유를 입력해야 합니다’(목업 data-needs). 보내면 창을 닫고 상태 줄 · 토스트.
 * - [요청 취소] = orgWithdrawMyRoleRequest(If-Match = 요청 rev).
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { MyAccount, RoleChangeRequestBody } from '@neodb/api-client';
import { ROLE_CHANGE_WITHDRAWN } from '@neodb/domain';
import { roleChangePrefill } from '@neodb/rules';
import { useApi, useMeData } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { useToast } from '../../shell/Toast';
import { FormDialog } from '../system/FormDialog';
import { useSystems } from '../system/useCatalog';
import { myKeys, useFail, useMyRoleRequest } from './myApi';
import { fmtReqAt, NO_CONFIRMER, roleReqLabel, roleReqToast } from './myRules';

const NEED_WHY = '사유를 입력해야 합니다';

/** 선택지 key → 본문(‘off’ · ‘sys:코드’ · 역할) */
export function roleBody(key: string, why: string): RoleChangeRequestBody {
  if (key === 'off') return { want: 'off', why };
  if (key.startsWith('sys:')) return { want: 'system', system: key.slice(4), why };
  return { want: 'role', role: key as NonNullable<RoleChangeRequestBody['role']>, why };
}

function RoleDialog(p: { opts: ReadonlyArray<{ key: string; label: string }>; init: { key: string | null; why: string }; onClose: () => void }) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const fail = useFail();
  const idem = useIdempotency();
  const [key, setKey] = useState(p.init.key ?? p.opts[0]?.key ?? '');
  const [why, setWhy] = useState(p.init.why);
  const [busy, setBusy] = useState(false);
  const blank = !why.trim();
  const send = async () => {
    if (blank || busy || !key) return;
    const body = roleBody(key, why.trim());
    setBusy(true);
    const r = await api.call('orgCreateMyRoleRequest', { body, headers: { 'Idempotency-Key': idem.key(JSON.stringify(body)) } });
    idem.settle(r);
    setBusy(false);
    if (!r.ok) return fail(r, '요청하지 않았습니다', myKeys.role(me.id));
    const label = p.opts.find((o) => o.key === key)?.label ?? roleReqLabel(r.data.request);
    void qc.invalidateQueries({ queryKey: myKeys.role(me.id) });
    p.onClose();
    // 처리할 관리자가 없으면(confirmers 0) 요청은 남았지만 관리자 지정이 필요하다고 알린다(계약 org-contract · 목업 205줄과 같은 결)
    if (r.data.confirmers) toast(roleReqToast(label), 'success');
    else toast(NO_CONFIRMER, 'danger');
  };
  return (
    <FormDialog
      id="mo-rolereq"
      title="역할 변경 요청"
      focusId="rr-role"
      backTo="#rr-open"
      onClose={p.onClose}
      foot={
        <>
          {blank && (
            <span className="needs-msg" role="status">
              {NEED_WHY}
            </span>
          )}
          <button className="btn" type="button" onClick={p.onClose}>
            취소
          </button>
          <button className="btn primary" type="button" id="rr-go" disabled={blank || busy} aria-disabled={blank || busy} aria-busy={busy || undefined} onClick={() => void send()}>
            요청
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-8">관리자(이데이터)에게 요청합니다. 자기 역할은 스스로 바꿀 수 없습니다.</div>
      <div className="field">
        <label htmlFor="rr-role">요청 역할</label>
        <select className="input" id="rr-role" value={key} onChange={(e) => setKey(e.target.value)}>
          {p.opts.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="rr-why">사유 *</label>
        <textarea className="input" id="rr-why" rows={2} value={why} aria-invalid={blank} onChange={(e) => setWhy(e.target.value)} />
      </div>
    </FormDialog>
  );
}

/** 역할 행 아래 상태 줄 + 오른쪽 [역할 변경 요청] + 창 */
export function useRoleRequest(acct: MyAccount | null | undefined) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const fail = useFail();
  const q = useMyRoleRequest();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const want = sp.get('req');
  const sysQ = sp.get('sys');
  const systems = useSystems(want === 'sys' && !!sysQ, { passive: true });
  const [open, setOpen] = useState<null | { opts: ReadonlyArray<{ key: string; label: string }>; init: { key: string | null; why: string } }>(null);
  const prefilled = useRef(false);
  const data = q.data;
  // 403 · 모델 화면에서 온 주소 — 선택지(·시스템 목록)를 받은 뒤 한 번만 연다(목업 208 · 209줄)
  useEffect(() => {
    if (prefilled.current || !data || !want) return;
    if (want === 'sys' && sysQ && systems.isPending) return;
    prefilled.current = true;
    const actor = { id: me.id, name: me.name, roles: [...me.roles], systems: [...me.systems], status: 'active' as const, kind: acct?.kind ?? me.kind ?? 'in', ...(acct ? { viewScope: acct.viewScope } : {}) };
    const pre = roleChangePrefill({ req: want, what: sp.get('what'), sys: sysQ }, data.options, systems.data ?? [], actor);
    if (!pre) return;
    const opts = pre.label && pre.key && !data.options.some((o) => o.key === pre.key) ? [...data.options, { key: pre.key, label: pre.label }] : data.options;
    setOpen({ opts, init: { key: pre.key, why: pre.why } });
  }, [data, want, sysQ, systems.isPending, systems.data, sp, me, acct]);

  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    const r0 = data?.pending;
    if (!r0 || busy) return;
    setBusy(true);
    const r = await api.call('orgWithdrawMyRoleRequest', { query: { requestId: r0.id }, headers: { 'If-Match': String(r0.rev) } });
    setBusy(false);
    if (!r.ok) return fail(r, '요청을 취소하지 않았습니다', myKeys.role(me.id));
    void qc.invalidateQueries({ queryKey: myKeys.role(me.id) });
    toast(ROLE_CHANGE_WITHDRAWN, 'info');
  };
  const pend = data?.pending ?? null;
  const state = (
    <div className="caption u-mt-8" id="rr-state">
      {pend && (
        <>
          <span className="badge b-info">요청 중</span> {roleReqLabel(pend)} · {fmtReqAt(pend.createdAt)} · 관리자 확인 대기{' '}
          <a
            href="#"
            id="rr-cancel"
            aria-disabled={busy || undefined}
            onClick={(e) => {
              e.preventDefault();
              void cancel();
            }}
          >
            요청 취소
          </a>
        </>
      )}
    </div>
  );
  const button = (
    <button className="btn sm" type="button" id="rr-open" aria-haspopup="dialog" disabled={!data} onClick={() => data && setOpen({ opts: data.options, init: { key: null, why: '' } })}>
      역할 변경 요청
    </button>
  );
  // 닫으면 403 · 모델 화면에서 온 req · what · sys를 주소에서 지운다 — 탭을 다녀와도(프로필을 다시 그려도) 다시 열리지 않게(F-1443). 해시(열린 탭)는 그대로
  const close = () => {
    setOpen(null);
    if (!want) return;
    const q = new URLSearchParams(sp);
    for (const k of ['req', 'what', 'sys']) q.delete(k);
    const s = q.toString();
    void nav({ pathname: loc.pathname, search: s ? `?${s}` : '', hash: loc.hash }, { replace: true });
  };
  const dialog = open && <RoleDialog opts={open.opts} init={open.init} onClose={close} />;
  return { state, button, dialog };
}
