/**
 * 사용자 상세 — 이름 · 부서 수정 요청 띠와 [거절] [승인](목업 settings.html 649 · 738 ~ 746줄, BH-settings-156 ~ 158 · FB-11).
 * - 요청은 관리 변경 확인 요청(org.admin_requests, kind profile — D-123 ⑦)이고 확인자는 Admin(users — D-130 ②).
 * - 승인 = 확인 창 → orgConfirmAdminRequest(If-Match rev). 실행 직전 권한 · 요청 · 지금 값의 재확인은 서버가 한다:
 *   요청 뒤 이름 · 부서가 이미 바뀌었으면 409 CONFLICT_STATE(stale) — 적용하지 않고 요청을 정리 · 신청자 알림 · 감사(서버).
 * - 거절 = 사유 창(목업 askReason) → orgRejectAdminRequest.
 * - 본인 요청이면 버튼 대신 ‘본인 요청은 다른 Admin이 처리합니다’. users 권한이 없으면 버튼 없음(이 탭 자체가 users 권한일 때만 보인다).
 * - 같은 파일 아래 RoleChangeBanner = 역할 변경 요청 띠(T-P5-005 · BH-settings-121 · 122).
 */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ROLE_CHANGE_ADMIN_DENY, roleChangeLabel, roleChangeRejectToast, type RoleChangeValues } from '@neodb/domain';
import { orgApi, type AdminRequest } from './org/orgApi';
import { useApi } from '../../context';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { inertOutside, trapTab } from '../../shell/modal';
import { useToast } from '../../shell/Toast';
import { failureSentence } from '../../session/failure';
import { profileRequestOf, type UserItem } from './userRules';
import { USERS_QUERY_KEY } from './useUsers';
import { USER_AR_KEY } from './useUserAdmin';

const pad = (n: number) => String(n).padStart(2, '0');
const at = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const reasonOf = (e: { detail?: unknown }) => (e.detail && typeof e.detail === 'object' ? (e.detail as { reason?: unknown }).reason : undefined);

/** 사유 창 — 목업 app.js 1483줄 askReason(제목 · 칸 이름 · 설명, 비우면 ‘칸 이름을(를) 적어 주세요’) */
function AskReason({ title, label, hint, busy, onOk, onClose }: { title: string; label: string; hint: string; busy: boolean; onOk: (why: string) => void; onClose: () => void }) {
  const [why, setWhy] = useState('');
  const [err, setErr] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const a = document.activeElement;
    const back = a instanceof HTMLElement ? a : null;
    inRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      release();
      if (back?.isConnected) back.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const ok = () => {
    if (busy) return;
    const v = why.trim();
    if (!v) {
      setErr(`${label}을(를) 적어 주세요`);
      inRef.current?.focus();
      return;
    }
    onOk(v);
  };
  return (
    <div className="overlay open" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id={`${id}-t`}>{title}</h3>
        </div>
        <div className="m-body">
          <p className="caption muted u-mt-0">{hint}</p>
          <label htmlFor={`${id}-in`}>
            {label} <b>*</b>
          </label>
          <textarea
            className="input"
            id={`${id}-in`}
            ref={inRef}
            rows={3}
            aria-required="true"
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? `${id}-e` : undefined}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
          />
          <div className="err" id={`${id}-e`}>
            {err}
          </div>
        </div>
        <div className="m-foot">
          <button className="btn" type="button" onClick={onClose}>
            취소
          </button>
          <span className="grow" />
          <button className="btn primary" type="button" aria-busy={busy || undefined} onClick={ok}>
            확인
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProfileRequestBanner({ user, self, reqs }: { user: UserItem; self: boolean; reqs: readonly AdminRequest[] | undefined }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  /** 창을 연 때의 요청 ID · 버전(If-Match)을 고정한다(F11-05) — 확정 전에 목록의 요청이 바뀌었으면 보내지 않는다 */
  const [ask, setAsk] = useState<{ mode: 'ok' | 'deny'; id: string; rev: number; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const r = profileRequestOf(reqs, user.id);
  if (!r && !ask) return null;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: USER_AR_KEY });
    void qc.invalidateQueries({ queryKey: USERS_QUERY_KEY });
  };
  /** 실패 — 권한 · 요청 바뀜 · 값 바뀜(stale)을 나눠 알린다(목업 740 ~ 745줄) */
  const failed = (res: { status: number; error: { code: string; message: string; detail?: unknown } }, head: string) => {
    refresh();
    if (res.status === 403) return toast('Admin 권한이 없어 처리할 수 없습니다', 'danger');
    if (res.error.code === 'CONFLICT_STATE' && reasonOf(res.error) === 'stale')
      return toast('요청 뒤 이름 · 부서가 이미 바뀌어 적용하지 않았습니다 — 신청자에게 다시 요청하도록 알렸습니다', 'danger');
    if (res.status === 409 || res.status === 404) return toast('그사이 요청이 취소되거나 바뀌었습니다 — 다시 확인하세요', 'info');
    return toast(failureSentence(head, res.error), 'danger');
  };
  type Pinned = NonNullable<typeof ask>;
  /** 확정 직전 — 지금 목록의 요청이 창을 연 때와 같은지(ID · 버전). 다르면 창을 닫고 다시 확인하라고(목업 F11-05 stillOk) */
  const same = (a: Pinned) => {
    if (r && r.id === a.id && r.rev === a.rev) return true;
    setAsk(null);
    refresh();
    toast('그사이 요청이 취소되거나 바뀌었습니다 — 다시 확인하세요', 'info');
    return false;
  };
  const confirm = async (a: Pinned) => {
    if (!same(a)) return;
    setBusy(true);
    try {
      const res = await orgApi.confirmAdminRequest(api, a.id, a.rev);
      setAsk(null);
      if (!res.ok) return failed(res, '승인하지 않았습니다');
      refresh();
      toast('승인했습니다 — 이름 · 부서를 바꾸고 신청자에게 알렸습니다', 'success');
    } finally {
      setBusy(false);
    }
  };
  const deny = async (a: Pinned, why: string) => {
    if (!same(a)) return;
    setBusy(true);
    try {
      const res = await orgApi.rejectAdminRequest(api, a.id, a.rev, why);
      setAsk(null);
      if (!res.ok) return failed(res, '거절하지 않았습니다');
      refresh();
      toast('요청을 거절하고 신청자에게 알렸습니다', 'info');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {r && (
        <div className="banner info u-mb-12" id="pr-ban">
          <i data-ic="info">
            <Icon name="info" size={14} />
          </i>
          <div className="grow">
            <b>이름 · 부서 수정 요청</b> — {r.text} · {at(r.createdAt)}
            <br />
            <span className="caption">{r.why}</span>
          </div>
          {self ? (
            <span className="caption muted">본인 요청은 다른 Admin이 처리합니다</span>
          ) : (
            <>
              <button className="btn sm" id="pr-deny" type="button" disabled={busy} onClick={() => setAsk({ mode: 'deny', id: r.id, rev: r.rev, text: r.text })}>
                거절
              </button>
              <button className="btn sm primary" id="pr-ok" type="button" disabled={busy} onClick={() => setAsk({ mode: 'ok', id: r.id, rev: r.rev, text: r.text })}>
                승인
              </button>
            </>
          )}
        </div>
      )}
      {ask?.mode === 'ok' && (
        <ConfirmDialog
          title="이름 · 부서 수정 승인"
          danger={false}
          body={
            <>
              <b>{user.name}</b>({user.id}) — {ask.text}
              <div className="caption muted u-mt-8">결재 문서 · 감사 기록에 남은 예전 이름은 그대로입니다.</div>
            </>
          }
          ok="승인"
          onCancel={() => setAsk(null)}
          onOk={() => void confirm(ask)}
        />
      )}
      {ask?.mode === 'deny' && (
        <AskReason title={`이름 · 부서 수정 요청 거절 — ${user.name}`} label="거절 사유" hint={ask.text} busy={busy} onClose={() => setAsk(null)} onOk={(why) => void deny(ask, why)} />
      )}
    </>
  );
}

/**
 * 계정 패널 — 역할 변경 요청 띠와 [거절](목업 settings.html 668 · 772줄, BH-settings-121 · 122).
 * - 요청 = 그 사람이 마이페이지에서 낸 role_change(대기). 거절은 사유 없이(role_change 거절 본문은 why 선택 — T-P5-001 RoleChangeRejectBody) If-Match rev.
 * - 서버가 거절 알림 · 감사 ‘역할 요청 거절’을 남긴다. 403이면 목업 문구 ‘Admin 권한이 없어 처리할 수 없습니다’(ROLE_CHANGE_ADMIN_DENY).
 * - 요청한 역할 · 시스템이 저장으로 채워지면 서버가 요청을 닫고(UpdateUserResult.roleRequestDone) 처리됨 알림을 보낸다(123) — 패널은 요청 목록을 다시 읽어 띠를 닫는다.
 */
export function RoleChangeBanner({ user, reqs, sysNames }: { user: UserItem; reqs: readonly AdminRequest[] | undefined; sysNames: Readonly<Record<string, string>> }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const r = reqs?.find((x) => x.kind === 'role_change' && x.status === 'wait' && x.target === user.id);
  if (!r) return null;
  const label = roleChangeLabel(r.after as unknown as RoleChangeValues, sysNames);
  const deny = async () => {
    setBusy(true);
    try {
      const res = await orgApi.rejectAdminRequest(api, r.id, r.rev, '');
      void qc.invalidateQueries({ queryKey: USER_AR_KEY });
      if (!res.ok) {
        if (res.status === 403) return toast(ROLE_CHANGE_ADMIN_DENY, 'danger');
        if (res.status === 409 || res.status === 404) return toast('그사이 요청이 취소되거나 바뀌었습니다 — 다시 확인하세요', 'info');
        return toast(failureSentence('거절하지 않았습니다', res.error), 'danger');
      }
      toast(roleChangeRejectToast(user.name), 'info');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="banner info u-mb-12" id="rq-ban">
      <i data-ic="info">
        <Icon name="info" size={14} />
      </i>
      <div className="grow">
        <b>역할 변경 요청</b> — {label} · {at(r.createdAt)}
        <br />
        <span className="caption">{r.why}</span>
      </div>
      <button className="btn sm" id="rq-deny" type="button" disabled={busy} onClick={() => void deny()}>
        거절
      </button>
    </div>
  );
}
