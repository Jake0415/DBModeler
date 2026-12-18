/**
 * 설정 › 사용자 · 역할 맨 위 인증 방식 막대(목업 settings.html 130 · 557 ~ 570줄, BH-settings-076 ~ 080) — T-P4-304.
 * - 방식 버튼(ID · 비밀번호 · + SSO 선택 · SSO만)은 미리보기 — 설명 · SSO 칸(프로토콜 · IdP 주소)만 바뀐다. 저장은 [인증 설정 저장] 하나(저장 바와 무관 — 목업 data-nodirty).
 * - 저장 = authUpdatePolicy(If-Match rev). SSO만 + 비상 로그인 관리자 없음 · SSO 설정 모자람은 서버가 409로 거절한다(문구 표).
 * - 권한: 계약 권한 users(Admin). 이 탭은 users 권한일 때만 보이지만, 지금 쓸 수 없으면(canNow) 버튼을 흐리게 + aria-disabled + 이유, 저장 버튼은 없다(목업 canEdit).
 * - 비밀값(인증서 · 클라이언트 비밀값)은 이 화면에 없다 — 설치 때 정하는 참조(file: · env:)라 저장된 값을 그대로 다시 보낸다.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { AuthPolicy } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { useToast } from '../../shell/Toast';
import { authSsoApi } from '../login/authSsoApi';
import { sysFailure } from './system/sysRules';
import { AUTH_ADMIN_ONLY, AUTH_DESC, AUTH_PROTOCOLS, AUTH_SEG, IDP_URL_PH, authConflictText, authDraftOf, authPlan, authRuleParts, authSavedText, type AuthDraft } from './authMailRules';

export const AUTH_POLICY_KEY = ['auth', 'policy'] as const;
/** 목업 settings.html 19 ~ 20줄 .authbar */
const BAR: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', marginBottom: 12, borderRadius: 'var(--r-lg)', boxShadow: 'var(--ring)', background: 'var(--surface)' };

class LoadError extends Error {
  constructor(readonly status: number) {
    super(String(status));
  }
}

/** 인증 방식 읽기(authGetPolicy) — 막대와 사용자 등록 안내(BH-settings-088 · TP6G6B5-03)가 한 캐시를 함께 쓴다 */
export const authPolicyQuery = (api: ReturnType<typeof useApi>) => ({
  queryKey: AUTH_POLICY_KEY,
  retry: false,
  refetchOnWindowFocus: false,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<AuthPolicy> => {
    const r = await authSsoApi.getPolicy(api, signal);
    if (!r.ok) throw new LoadError(r.status);
    return r.data;
  },
});

export function AuthBar() {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const canEdit = canNow(me, 'users', today);
  const q = useQuery<AuthPolicy, LoadError>(authPolicyQuery(api));
  const [draft, setDraft] = useState<AuthDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const urlRef = useRef<HTMLInputElement>(null);
  // 받은(저장한) 값으로 미리보기를 맞춘다
  useEffect(() => {
    if (q.data) setDraft(authDraftOf(q.data));
  }, [q.data]);

  if (q.error)
    return (
      <div className="authbar" id="authbar" style={BAR}>
        <span className="k u-fw-500">인증 방식</span>
        <span className="caption muted">{failureSentence('인증 설정을 불러오지 못했습니다')}</span>
      </div>
    );
  const p = q.data;
  if (!p || !draft) return <div className="authbar" id="authbar" style={BAR} aria-busy="true" />;
  const rule = authRuleParts(p);
  const off = canEdit ? {} : { 'aria-disabled': true as const, title: AUTH_ADMIN_ONLY };

  const save = async () => {
    if (!canEdit || busy) return;
    const plan = authPlan(p, draft);
    if (!plan.ok) {
      toast(plan.text, 'danger');
      urlRef.current?.focus();
      return;
    }
    setBusy(true);
    const r = await authSsoApi.updatePolicy(api, plan.body, p.rev);
    setBusy(false);
    if (r.ok) {
      qc.setQueryData(AUTH_POLICY_KEY, r.data);
      toast(authSavedText(r.data.mode), 'success');
      return;
    }
    const x = sysFailure(r, 'save');
    if (x.kind === 'session') {
      const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search + loc.hash));
      void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
      return;
    }
    if (x.kind === 'actor') return;
    if (r.status === 409 && r.error.code === 'CONFLICT_STATE') {
      const reason = r.error.detail && typeof r.error.detail === 'object' ? (r.error.detail as { reason?: unknown }).reason : undefined;
      return toast(authConflictText(reason, r.error.message), 'danger');
    }
    if (r.status === 400 && r.error.message) return toast(r.error.message, 'danger');
    if (r.error.code === 'CONFLICT_STALE_REVISION') void qc.invalidateQueries({ queryKey: AUTH_POLICY_KEY });
    toast(x.kind === 'toast' ? x.text : failureSentence('저장하지 않았습니다'), 'danger');
  };

  return (
    <div className="authbar" id="authbar" style={BAR}>
      <span className="k u-fw-500">인증 방식</span>
      <span className="seg" id="au-mode" role="group" aria-label="인증 방식">
        {AUTH_SEG.map((s) => (
          <button key={s.v} type="button" data-v={s.v} className={draft.mode === s.v ? 'on' : ''} {...off} onClick={() => canEdit && setDraft({ ...draft, mode: s.v })}>
            {s.label}
          </button>
        ))}
      </span>
      <span className="caption muted" id="au-desc">
        {AUTH_DESC[draft.mode]}
      </span>
      {draft.mode !== 'local' && (
        <>
          <label className="caption">
            SSO{' '}
            <select className="input" id="au-proto" aria-label="SSO" value={draft.protocol} {...off} onChange={(e) => canEdit && setDraft({ ...draft, protocol: e.target.value as AuthDraft['protocol'] })}>
              {AUTH_PROTOCOLS.map((x) => (
                <option key={x.v} value={x.v}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <input
            className="input mono u-h-28 u-w-240"
            id="au-url"
            ref={urlRef}
            aria-label="IdP 주소"
            placeholder={IDP_URL_PH}
            value={draft.url}
            readOnly={!canEdit}
            {...off}
            onChange={(e) => setDraft({ ...draft, url: e.target.value })}
          />
        </>
      )}
      <span className="grow" style={{ flex: 1 }} />
      <span className="caption muted">
        비밀번호 <b>{rule.strong}</b>
        {rule.rest}
      </span>
      {canEdit && (
        <button type="button" className="btn sm" id="au-save" aria-busy={busy || undefined} onClick={() => void save()}>
          인증 설정 저장
        </button>
      )}
    </div>
  );
}
