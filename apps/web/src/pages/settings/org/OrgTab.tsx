/**
 * 설정 › 기관 탭(SC-40) — 목업 settings.html 57 ~ 97줄.
 * - 기관 정보(T-P4-103 · F-779): 기관명 · 기관 사전 이름 — orgGetInfo / orgUpdateInfo(If-Match rev). 저장 바에 변경으로 잡힌다
 * - 사업 · 외부 계정(N-03 · R-09 · R-10): ProjectsSection — 바로 적용(저장 바와 무관)
 * - 결재: 확인 대기 띠(관리 변경 요청 — orgListAdminRequests · 신청자 본인 [요청 취소]) · 사전 신청 최종 승인 · 결재선 템플릿(읽기 전용) · 자기 승인 · 마지막 변경
 * - 저장 바: 저장하지 않은 변경 n건 · [변경 보기] · [되돌리기] · [저장](Ctrl+S). 결재 정책은 사유를 묻고 approvalsUpdatePolicy(If-Match ver).
 *   느슨해지는 변경(사전 최종 승인 끄기 · 자기 승인 허용)은 ‘결재 정책 — 기관 담당자 확인 요청’ 사유 창 → 서버가 그 부분을 관리 변경 요청으로(R-01),
 *   응답 = 지금 적용된 정책 + adminRequest → 폼은 적용 중 값, ‘기관 담당자 확인을 요청했습니다 …’ + 확인 대기 띠. 확인할 기관 담당자가 없으면 409 no_confirmer.
 * - 409(정책 판 경합)면 정책을 다시 받아 내가 고친 칸만 최신 판 위에 다시 얹는다(TP2205-01).
 * - 편집값(draft · info)은 설정 페이지가 들고 있다 — 탭을 바꿔도 남고, 다른 화면으로 가면 페이지의 확인 창이 묻는다
 * - 알림 · 연결 › 메일 알림(T-P4-304 · F-779): SMTP 서버(호스트:포트 한 칸) · 발신 주소 — orgGetMail / orgUpdateMail(If-Match rev), 저장 바에 변경으로 잡힌다.
 *   [테스트 발송] = orgTestMail(멱등 키). 계정 · 비밀번호 참조는 설치 때 정한 값 그대로 — 비밀번호 값은 화면에 없다(판정 settings/authMailRules).
 *   메일 설정을 못 받으면 두 칸 · [테스트 발송]을 흐리게 + 이유(기관 탭의 나머지는 그대로).
 * - 운영 목표(T-P5-005 · 목업 86 ~ 89줄): 목표 준수율 · 결재 기한 — approvalsUpdatePolicy의 goalPct · slaDays(바뀐 칸만). 칸 검사는 입력 그대로(domain opsGoalError — 자동으로 고치지 않음),
 *   범위 밖이 있으면 저장 전체를 멈추고 첫 칸 포커스 · ‘허용 범위를 벗어난 값 n건’(서버 400 detail.fields도 같은 문구). 마지막 변경은 ‘설정 변경 — 운영 목표’
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { ApprovalPolicy } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../../context';
import { canNow } from '../../../session/access';
import { authRedirect } from '../../../session/authRedirect';
import { failureSentence } from '../../../session/failure';
import { safeReturnTo } from '../../../session/returnTo';
import { exitState } from '../../../session/sessionExit';
import { checkUser, staleUserText, USER_UNKNOWN } from '../../../session/userCheck';
import { inertOutside, trapTab } from '../../../shell/modal';
import { useToast } from '../../../shell/Toast';
import { reasonError } from '../../approvals/apprRules';
import { sysFailure } from '../system/sysRules';
import { useAllUsers } from '../useUsers';
import { orgApi, type AdminRequest, type OrgInfo, type PolicySaved } from './orgApi';
import {
  AR_GONE, AR_NOT_REQUESTER, AR_WAIT_NOTE, INFO_FIELD_NAME, LOOSE_TITLE, NO_CONFIRMER, arBanText, arWithdrawnText, daysUntil, dropLoose, finText, hasConfirmer,
  infoEdit, infoView, findRowLast, lastText, type LastRow, type RowLast, looseCanceledText, partialInfoLooseDroppedText, partialSavedText, looseHint, looseMadeText, looseOf, orgChanges, orgDirtyN, orgEdit, orgRebase, orgView, type InfoDraft, type OrgDraft, type OrgSync,
} from './orgRules';
import { ProjectsSection } from './ProjectsSection';
import { MAIL_TEST_TOAST, OPS_GOAL_FIELDS, opsGoalBadFields, opsGoalError, opsGoalSaveBlocked, type OpsGoalField, type OrgMail } from '@neodb/domain';
import { GOAL_FIELD_NAME, GOAL_INPUT_ID, goalBody, goalOf, goalView, orgSavedToastText } from './orgRules';
import { authSsoApi } from '../../login/authSsoApi';
import { MAIL_FIELD_NAME, mailEdit, mailPlan, mailView, type MailDraft } from '../authMailRules';

export const POLICY_KEY = ['approvals', 'policy'] as const;
export const INFO_KEY = ['org', 'info'] as const;
export const MAIL_KEY = ['org', 'mail'] as const;
export const AR_KEY = ['org', 'admin-requests', 'wait'] as const;
const hhmm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
type Fail = { ok: false; status: number; error: { code: string; message: string; field?: string; detail?: unknown } };
/** 사용자 확인 중 편집값이 바뀐 경우(TP4G6S7-02) — 잠금으로 막지만, 지나쳐도 클릭 당시 값으로 보내지 않는다 */
export const EDITED_WHILE_CHECKING = '확인하는 동안 입력이 바뀌어 저장하지 않았습니다 — 다시 저장하세요';
const reasonOf = (r: Fail): string | undefined => (r.error.detail && typeof r.error.detail === 'object' ? (r.error.detail as { reason?: string }).reason : undefined);
/** 결재 정책 저장 400의 운영 목표 칸(detail.fields — OpsGoalFields) — 아는 칸만, 계약 순서대로 */
const goalFieldsOf = (r: Fail): OpsGoalField[] => {
  const f = r.error.detail && typeof r.error.detail === 'object' ? (r.error.detail as { fields?: unknown }).fields : undefined;
  return Array.isArray(f) ? OPS_GOAL_FIELDS.filter((k) => f.includes(k)) : [];
};

class LoadError extends Error {
  constructor(readonly status: number) {
    super(String(status));
  }
}

function usePolicy() {
  const api = useApi();
  return useQuery<ApprovalPolicy, LoadError>({
    queryKey: POLICY_KEY,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGetPolicy', { signal });
      if (!r.ok) throw new LoadError(r.status);
      return r.data;
    },
  });
}
function useOrgMail() {
  const api = useApi();
  return useQuery<OrgMail, LoadError>({
    queryKey: MAIL_KEY,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await authSsoApi.getMail(api, signal);
      if (!r.ok) throw new LoadError(r.status);
      return r.data;
    },
  });
}
function useOrgInfo() {
  const api = useApi();
  return useQuery<OrgInfo, LoadError>({
    queryKey: INFO_KEY,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await orgApi.getInfo(api, signal);
      if (!r.ok) throw new LoadError(r.status);
      return r.data;
    },
  });
}
function useWaitingPolicyRequests() {
  const api = useApi();
  return useQuery<AdminRequest[], LoadError>({
    queryKey: AR_KEY,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await orgApi.listAdminRequests(api, signal);
      if (!r.ok) throw new LoadError(r.status);
      return r.data.items.filter((x) => x.kind === 'policy_loosen' && x.status === 'wait');
    },
  });
}

/**
 * 사유 창 — plain = 결재 정책 저장(사유가 비면 확인을 흐리게 + 이유), loose = 목업 askReason(‘확인’ 누를 때 ‘사유을(를) 적어 주세요’ + 칸 포커스)
 */
export function ReasonDialog({ kind, hint, busy, onOk, onClose }: { kind: 'plain' | 'loose'; hint?: string; busy: boolean; onOk: (why: string) => void; onClose: () => void }) {
  const [why, setWhy] = useState('');
  const [tried, setTried] = useState(false);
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
  const loose = kind === 'loose';
  const err = loose ? (tried && !why.trim() ? '사유을(를) 적어 주세요' : null) : reasonError(why);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      // 응답을 기다리는 동안은 닫지 않는다 — 서버가 접수했을 수 있는데 ‘만들지 않았습니다’라고 안내하지 않게(TP4105-02)
      if (!busy) onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const ok = () => {
    if (busy) return;
    if (loose) {
      if (!why.trim()) {
        setTried(true);
        inRef.current?.focus();
        return;
      }
      return onOk(why.trim());
    }
    if (!err) onOk(why.trim());
  };
  return (
    <div className="overlay open" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id={`${id}-t`}>{loose ? LOOSE_TITLE : '결재 정책 저장'}</h3>
        </div>
        <div className="m-body">
          <p className="caption muted u-mt-0">{loose ? hint : '저장하면 다음 신청부터 적용됩니다. 사유는 감사 로그에 남습니다.'}</p>
          <label htmlFor={`${id}-in`}>
            {loose ? '사유' : '변경 사유'} <b>*</b>
          </label>
          <textarea
            className="input"
            id={`${id}-in`}
            ref={inRef}
            rows={3}
            aria-required="true"
            aria-invalid={(loose && !!err) || undefined}
            aria-describedby={err ? `${id}-e` : undefined}
            value={why}
            readOnly={busy}
            // 계정 확인 · 저장 중에는 사유도 잠근다 — 화면 사유와 감사 로그 사유가 어긋나지 않게(TP4G6S7-R01)
            onChange={(e) => {
              if (!busy) setWhy(e.target.value);
            }}
          />
          {loose && (
            <div className="err" id={`${id}-e`}>
              {err}
            </div>
          )}
        </div>
        <div className="m-foot">
          {!loose && err && (
            <span className="caption u-danger grow" id={`${id}-e`}>
              {err}
            </span>
          )}
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            취소
          </button>
          {loose && <span className="grow" />}
          <button type="button" className="btn primary" aria-disabled={(!loose && !!err) || busy || undefined} onClick={ok}>
            {loose ? '확인' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 확인 대기 띠(목업 drawAR) — 결재 정책 요청 중 대기만, 신청자 본인에게 [요청 취소] */
function PolicyRequestBanner() {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const toast = useToast();
  const q = useWaitingPolicyRequests();
  const [busy, setBusy] = useState(false);
  if (!q.data?.length) return <div id="ar-ban" />;
  const withdraw = async (r: AdminRequest) => {
    if (busy) return;
    setBusy(true);
    const x = await orgApi.withdrawAdminRequest(api, r.id, r.rev);
    setBusy(false);
    void qc.invalidateQueries({ queryKey: AR_KEY });
    if (x.ok) return toast(arWithdrawnText(r.no), 'info');
    const f = x as Fail;
    if (f.status === 403 && reasonOf(f) === 'not_requester') return toast(AR_NOT_REQUESTER, 'danger');
    if (f.status === 409 || f.status === 404) return toast(AR_GONE, 'info');
    toast(failureSentence('요청을 취소하지 못했습니다'), 'danger');
  };
  return (
    <div id="ar-ban">
      {q.data.map((r) => {
        const t = arBanText(r);
        return (
          <div className="banner warning u-mb-8" key={r.id} data-ar={r.no}>
            <div className="grow caption">
              <b>{t.head}</b> — {t.sub}
              <br />
              {AR_WAIT_NOTE}
            </div>
            {r.requester === me.id && (
              <button type="button" className="btn sm" data-arwd={r.no} aria-disabled={busy || undefined} onClick={() => void withdraw(r)}>
                요청 취소
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function OrgTab({
  draft,
  setDraft,
  sync,
  setSync,
  info,
  setInfo,
  mail = null,
  setMail = () => {},
}: {
  draft: OrgDraft | null;
  setDraft: (d: OrgDraft | null) => void;
  sync: OrgSync;
  setSync: (s: OrgSync) => void;
  info: InfoDraft | null;
  setInfo: (d: InfoDraft | null) => void;
  mail?: MailDraft | null;
  setMail?: (d: MailDraft | null) => void;
}) {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const q = usePolicy();
  const iq = useOrgInfo();
  const mq = useOrgMail();
  const [testing, setTesting] = useState(false);
  const mailRefs = { server: useRef<HTMLInputElement>(null), from: useRef<HTMLInputElement>(null) };
  const users = useAllUsers(canNow(me, 'users', today));
  // 마지막 변경 — 행마다 그 행의 최신 감사(목업 436 · BH-settings-024). 정책 판(ver)이 바뀌면 다시 읽는다. 감사를 볼 수 없거나 못 받으면 빈 글
  const lastQ = useQuery({
    queryKey: ['settings', 'org-last', q.data?.ver ?? null],
    enabled: !!q.data && canNow(me, 'audit.view', today),
    queryFn: async ({ signal }) => {
      // 행마다 nextCursor를 따라가며 act · 대상이 정확히 맞는 최신 한 건(TP4G6S7-03 — 첫 100건에 기대지 않는다)
      const out = {} as Record<LastRow, RowLast>;
      for (const row of ['결재선', '자기 승인', '운영 목표'] as const) {
        out[row] = await findRowLast(async (cursor) => {
          const r = await api.call('auditLogListEvents', { query: { q: `설정 변경 — ${row}`, period: 'all', limit: 100, ...(cursor ? { cursor } : {}) }, signal });
          if (!r.ok) throw new Error(r.error.code);
          return r.data;
        }, row);
      }
      return out;
    },
  });
  const [asking, setAsking] = useState<null | { kind: 'plain' } | { kind: 'loose'; what: string; keys: Array<'finalDict' | 'selfAppr'> }>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pop, setPop] = useState(false);
  /** 저장 전 사용자 확인 중(BH-settings-038) */
  const [checking, setChecking] = useState(false);
  const diffRef = useRef<HTMLButtonElement>(null);
  /** 저장 중 · 409 뒤 최신 정책을 받는 중 · 받지 못함 — 끝날 때까지 편집 · 되돌리기 · 저장을 잠근다(TP2205-R1-01 · R2-01) */
  const busy = sync?.phase === 'saving';
  const rebasing = sync?.phase === 'rebasing';
  const failed = sync?.phase === 'failed' ? sync : null;
  /** 사용자 확인 중에도 편집 · 되돌리기를 잠근다 — 확인 응답 전에 바뀐 값이 클릭 당시 값으로 저장되지 않게(TP4G6S7-02) */
  const locked = sync !== null || checking;
  /** 지금 편집값(초안 · 기관 정보 · 메일) — 사용자 확인 뒤 클릭 당시와 같은지 본다(TP4G6S7-02) */
  const editsRef = useRef<readonly unknown[]>([]);
  /** 확인 요청 세대 — 언마운트(탭 이동 · 뒤로가기)면 올려서, 늦게 온 확인 응답이 쓰기를 시작하지 않게 한다(TP4G6S7-R02) */
  const genRef = useRef(0);
  useLayoutEffect(() => {
    const g = genRef;
    return () => {
      g.current += 1;
    };
  }, []);
  // ‘저장됨 · HH:MM’은 2.5초 보이고 사라진다(BH-settings-036)
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 2500);
    return () => clearTimeout(t);
  }, [saved]);
  // 변경 보기 — 바깥 클릭 · Esc로 닫힘(BH-settings-034)
  useEffect(() => {
    if (!pop) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('#sb-pop, #sb-diff')) setPop(false);
    };
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPop(false);
      diffRef.current?.focus();
    };
    document.addEventListener('click', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('click', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, [pop]);
  const startRef = useRef<() => void>(() => {});
  // Ctrl+S — 저장(변경이 없으면 ‘바뀐 설정이 없습니다’)
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's' || e.altKey || e.shiftKey) return;
      e.preventDefault();
      startRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const toLogin = (r: { status: number; error: Parameters<typeof authRedirect>[1] }) => {
    const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search + loc.hash));
    // 세션 종료 표지(exitState) — 저장하지 않은 변경 확인(useBlocker)에 막히지 않고 로그인으로 간다(TP109-14 · BH-settings-038)
    void nav(to ? to.to : '/login', { replace: true, state: exitState((to?.state as object | null) ?? null) });
  };
  /** 409 뒤 — 캐시가 아니라 서버의 최신 판을 직접 받는다. 받지 못하면 잠근 채 [다시 시도](TP2205-R2-01) */
  const resync = async (base: ApprovalPolicy, mine: OrgDraft | null) => {
    setSync({ phase: 'rebasing', base, mine });
    const r = await api.call('approvalsGetPolicy', {});
    if (!r.ok) {
      if (sysFailure(r, 'save').kind === 'session') return toLogin(r);
      return setSync({ phase: 'failed', base, mine });
    }
    // F-363: 복구 중 따로 시작된 일반 정책 조회는 취소한다
    await qc.cancelQueries({ queryKey: POLICY_KEY });
    qc.setQueryData(POLICY_KEY, r.data);
    const rb = orgRebase(base, r.data, mine);
    setDraft(rb.draft);
    setSync(null);
    if (rb.clash.length) toast(`다른 관리자가 ${rb.clash.join(' · ')}도 바꿨습니다. 최신 값을 확인한 뒤 다시 고르세요`, 'info');
  };
  // 화면 우선순위: 복구 상태 > 일반 조회 오류 > 일반 화면(TP2205-R3-01)
  const recovering = sync !== null && sync.phase !== 'saving' ? sync : null;
  if (q.error && !recovering) return <div className="pad u-danger" id="org-err">{failureSentence('불러오지 못했습니다')}</div>;
  const p = q.data ?? recovering?.base;
  if (!p) return <div className="pad" aria-busy="true" />;
  const cur = orgView(p, draft);
  const iBase = iq.data ?? null;
  const iCur = iBase ? infoView(iBase, info) : null;
  const infoN = info ? Object.keys(info).length : 0;
  const mBase = mq.data ?? null;
  const mCur = mBase ? mailView(mBase, mail) : null;
  const mailN = mail ? Object.keys(mail).length : 0;
  const n = orgDirtyN(p, draft) + infoN + mailN;
  editsRef.current = [draft, info, mail];
  const edit = (patch: OrgDraft) => {
    if (locked) return;
    setSaved(null);
    setDraft(orgEdit(p, draft, patch));
  };
  const editMail = (patch: MailDraft) => {
    if (locked || !mBase) return;
    setSaved(null);
    setMail(mailEdit(mBase, mail, patch));
  };
  /** [테스트 발송] — 저장된 설정으로 요청한 사람에게(목업 92줄) */
  const testMail = async () => {
    if (testing || !mBase) return;
    setTesting(true);
    const r = await authSsoApi.testMail(api);
    setTesting(false);
    if (r.ok) return toast(MAIL_TEST_TOAST, 'info');
    const x = sysFailure(r, 'save');
    if (x.kind === 'session') return toLogin(r);
    if (x.kind === 'actor') return;
    toast(r.status === 409 && r.error.message ? r.error.message : x.kind === 'toast' ? x.text : failureSentence('보내지 않았습니다'), 'danger');
  };
  const editInfo = (patch: InfoDraft) => {
    if (locked || !iBase) return;
    setSaved(null);
    setInfo(infoEdit(iBase, info, patch));
  };
  const owners = users.data ? users.data.filter((u) => u.roles.includes('owner') && u.status === 'active').length : null;
  const lastLine = lastText(lastQ.data?.['결재선']);
  const lastSelf = lastText(lastQ.data?.['자기 승인']);
  const lastGoal = lastText(lastQ.data?.['운영 목표']);
  const goal = goalView(p, draft);
  /** 범위 밖 · 형식 틀린 칸이 있으면 저장 전체를 멈춘다(목업 486 · 487줄 — 첫 칸 포커스 · 건수) */
  const goalBlocked = (fields: readonly OpsGoalField[]) => {
    const el = () => document.getElementById(GOAL_INPUT_ID[fields[0]!]);
    el()?.focus();
    // 저장 중 잠금(disabled)이 풀린 뒤에 다시 — 서버 400 뒤에는 잠금 해제가 다음 그리기에서 반영된다
    setTimeout(() => el()?.focus(), 0);
    toast(opsGoalSaveBlocked(fields.length), 'danger');
  };
  const onOff = (on: boolean) => (on ? '켬' : '끔');
  const shown = (v: string) => (v === '' ? '(빈 값)' : v);
  /** 변경 보기 줄 — ‘(탭) · (행 이름 · 칸) 전 → 후’ */
  const diffLines: string[] = [];
  if (iBase && info) for (const k of ['name', 'dictName'] as const) if (info[k] !== undefined) diffLines.push(`기관 · 기관 정보 · ${INFO_FIELD_NAME[k]} ${shown(iBase[k])} → ${shown(info[k]!)}`);
  if (mBase && mail) {
    const was = mailView(mBase, null);
    for (const k of ['server', 'from'] as const) if (mail[k] !== undefined) diffLines.push(`기관 · 메일 알림 · ${MAIL_FIELD_NAME[k]} ${shown(was[k])} → ${shown(mail[k]!)}`);
  }
  if (draft?.finalDict !== undefined && draft.finalDict !== p.finalDict) diffLines.push(`기관 · 사전 신청 최종 승인 ${onOff(p.finalDict)} → ${onOff(draft.finalDict)}`);
  if (draft?.selfAppr !== undefined && draft.selfAppr !== p.selfAppr) diffLines.push(`기관 · 자기 승인 ${p.selfAppr ? '허용' : '비허용'} → ${draft.selfAppr ? '허용' : '비허용'}`);
  for (const k of OPS_GOAL_FIELDS) if (draft?.[k] !== undefined) diffLines.push(`기관 · 운영 목표 · ${GOAL_FIELD_NAME[k]} ${goalOf(p, k)} → ${shown(draft[k]!)}`);

  /** 저장 — why = null이면 결재 정책은 보내지 않는다(기관 정보만). looseKeys = 이번 저장에서 느슨해지는 칸(409 no_confirmer 때 편집값에서 뺀다) */
  const save = async (why: string | null, looseKeys: Array<'finalDict' | 'selfAppr'> = []) => {
    setSync({ phase: 'saving' });
    const changes: string[] = [];
    if (mailN && mBase && mCur) {
      const plan = mailPlan(mBase, mCur);
      const r = plan.ok ? await authSsoApi.updateMail(api, plan.body, mBase.rev) : null;
      if (!r?.ok) {
        setAsking(null);
        setSync(null);
        if (!r) return;
        const x = sysFailure(r as never, 'save');
        if (x.kind === 'session') return toLogin(r as never);
        if (x.kind === 'actor') return;
        const f = r as Fail;
        toast(f.error.message && (f.status === 400 || f.status === 409) ? f.error.message : x.kind === 'toast' ? x.text : failureSentence('저장하지 않았습니다'), 'danger');
        if (f.status === 409) void qc.invalidateQueries({ queryKey: MAIL_KEY });
        return;
      }
      qc.setQueryData(MAIL_KEY, r.data);
      setMail(null);
      changes.push('메일 알림');
    }
    if (infoN && iBase && iCur) {
      const r = await orgApi.updateInfo(api, { name: iCur.name.trim(), dictName: iCur.dictName.trim() }, iBase.rev);
      if (!r.ok) {
        setAsking(null);
        setSync(null);
        const x = sysFailure(r as never, 'save');
        if (x.kind === 'session') return toLogin(r as never);
        if (x.kind === 'actor') return;
        // 메일 알림은 이미 저장됐다 — 무엇이 저장됐고 무엇이 저장 바에 남았는지 나눠 알린다(TP4304-02)
        if (changes.length) toast(partialSavedText(changes, '기관 정보', orgDirtyN(p, draft) ? ['기관 정보', '결재 정책'] : ['기관 정보']), 'info');
        const f = r as Fail;
        toast(f.status === 400 && f.error.message ? `저장하지 않았습니다 — ${f.error.message}` : x.kind === 'toast' ? x.text : failureSentence('저장하지 않았습니다'), 'danger');
        if (f.status === 409) void qc.invalidateQueries({ queryKey: INFO_KEY });
        return;
      }
      qc.setQueryData(INFO_KEY, r.data);
      setInfo(null);
      changes.push('기관 정보');
    }
    const infoSaved = changes.length > 0;
    if (why === null) {
      setAsking(null);
      setSync(null);
      setSaved(hhmm());
      toast(orgSavedToastText(changes, ['기관']), 'success');
      return;
    }
    const r = await api.call('approvalsUpdatePolicy', { body: { ...cur, ...goalBody(p, draft), why }, headers: { 'If-Match': String(p.ver) } });
    setAsking(null);
    if (r.ok) {
      const data = r.data as PolicySaved;
      const { adminRequest, ...applied } = data;
      qc.setQueryData(POLICY_KEY, applied);
      setDraft(null);
      setSync(null);
      changes.push(...orgChanges(p, applied));
      if (changes.length || !adminRequest) {
        setSaved(hhmm());
        toast(orgSavedToastText(changes, ['기관']), 'success');
      }
      if (adminRequest) {
        toast(looseMadeText(daysUntil(adminRequest.until, new Date())), 'info');
        void qc.invalidateQueries({ queryKey: AR_KEY });
      }
      return;
    }
    const x = sysFailure(r, 'save');
    const noConfirmer = r.status === 409 && r.error.code === 'CONFLICT_STATE' && reasonOf(r as Fail) === 'no_confirmer';
    // 느슨해지는 부분은 적용 중 값 그대로(편집값에서 뺀다) — 안내는 실제로 남는 변경 기준(TP4103-R01)
    const rest = noConfirmer ? dropLoose(draft, looseKeys) : draft;
    // 메일 알림 · 기관 정보 중 실제로 저장된 것만 저장됐다고 — 무엇이 초안으로 남았는지 나눠 알린다(TP4103-01 · TP4304-02)
    if (infoSaved) toast(noConfirmer ? partialInfoLooseDroppedText(orgDirtyN(p, rest), changes) : partialSavedText(changes, '결재 정책', ['결재 정책']), 'info');
    if (x.kind === 'session') {
      setSync(null);
      return toLogin(r);
    }
    if (x.kind === 'actor') return setSync(null);
    // 운영 목표 범위 밖(400 detail.fields — T-P5-001 OpsGoalFields) — 아무것도 저장하지 않았다, 편집 그대로 · 첫 칸 포커스
    const badGoals = goalFieldsOf(r as Fail);
    if (r.status === 400 && badGoals.length) {
      setSync(null);
      return goalBlocked(badGoals);
    }
    if (noConfirmer) {
      // 결재 정책은 아무것도 저장하지 않았다
      toast(NO_CONFIRMER, 'danger');
      setDraft(rest);
      return setSync(null);
    }
    toast(x.text, 'danger');
    if (r.status !== 409) return setSync(null);
    await resync(p, draft);
  };
  /** [저장] · Ctrl+S — 느슨해지는 변경이면 확인 요청 사유 창, 그 밖 결재 정책 변경은 저장 사유 창, 기관 정보만이면 바로 */
  const start = () => {
    if (locked || asking || checking) return;
    // 모든 값을 먼저 검사 — 운영 목표 칸 오류가 있으면 저장 전체를 멈춘다(목업 485 ~ 487줄 R-01)
    const bad = opsGoalBadFields(goal);
    if (bad.length) return goalBlocked(bad);
    if (!n) return toast('바뀐 설정이 없습니다', 'info');
    if (iCur && infoN && (!iCur.name.trim() || !iCur.dictName.trim())) return toast('저장하지 않았습니다 — 기관명 · 기관 사전 이름을 입력하세요', 'danger');
    if (mBase && mCur && mailN) {
      const plan = mailPlan(mBase, mCur);
      if (!plan.ok) {
        mailRefs[plan.field].current?.focus();
        return toast(`저장하지 않았습니다 — ${plan.text}`, 'danger');
      }
    }
    void startChecked();
  };
  /**
   * 다른 탭에서 사용자가 바뀌었으면(같은 세션 쿠키) 보내지 않는다 — 안내 + [새로고침], 입력은 그대로(BH-settings-038 · 목업 liveRoleChanged → staleRoleToast).
   * 서버의 행위자 거절(409)은 그대로 — 화면이 저장 전에 먼저 알아차린다. 확인 중에는 저장 바를 잠근다(두 번 누름 방지)
   */
  const confirmUser = async (): Promise<boolean> => {
    const at = editsRef.current;
    const gen = genRef.current;
    setChecking(true);
    const who = await checkUser(api, me);
    // 확인 중 화면을 떠났으면(언마운트) 이 요청은 취소 — 쓰지도 · 안내하지도 않는다(TP4G6S7-R02)
    if (genRef.current !== gen) return false;
    setChecking(false);
    if (who.kind === 'session') {
      toLogin(who);
      return false;
    }
    if (who.kind === 'other') {
      toast(staleUserText(who.now), 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
      return false;
    }
    if (who.kind === 'unknown') {
      toast(USER_UNKNOWN, 'danger');
      return false;
    }
    // 잠금을 지나 편집값이 바뀌었으면 클릭 당시 값으로 보내지 않는다(TP4G6S7-02)
    if (editsRef.current.some((x, i) => x !== at[i])) {
      toast(EDITED_WHILE_CHECKING, 'info');
      return false;
    }
    return true;
  };
  const startChecked = async () => {
    if (!(await confirmUser())) return;
    if (!orgDirtyN(p, draft)) return void save(null);
    const l = looseOf(p, cur);
    if (!l.keys.length) return setAsking({ kind: 'plain' });
    if (hasConfirmer(users.data, me.id) === false) {
      toast(NO_CONFIRMER, 'danger');
      const rest = dropLoose(draft, l.keys);
      setDraft(rest);
      return;
    }
    setAsking({ kind: 'loose', what: l.what, keys: l.keys });
  };
  startRef.current = start;
  return (
    <div className="set-wrap">
      <h3 className="set-sec first">기관 정보</h3>
      <div className="set-row">
        <div className="l">
          <b>기관</b>
          <span>상단 바와 산출물에 표시</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="org-name">기관명</label>
            <input className="input" id="org-name" value={iCur?.name ?? ''} disabled={!iCur || locked} onChange={(e) => editInfo({ name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="org-dict">기관 사전 이름</label>
            <input className="input" id="org-dict" value={iCur?.dictName ?? ''} disabled={!iCur || locked} onChange={(e) => editInfo({ dictName: e.target.value })} />
          </div>
        </div>
        {iq.error && (
          <div className="aside">
            <span className="u-danger" id="org-info-err">
              {failureSentence('기관 정보를 불러오지 못했습니다')}
            </span>
          </div>
        )}
      </div>
      <h3 className="set-sec">사업 · 외부 계정</h3>
      <div className="set-row wide">
        <div className="l">
          <b>사업</b>
          <span>외주 · 감리 계정이 속하는 단위 — 사업 기간이 계정 사용 기한의 기본값</span>
        </div>
        <ProjectsSection />
      </div>
      <h3 className="set-sec">결재</h3>
      <PolicyRequestBanner />
      <div className="set-row">
        <div className="l">
          <b>사전 신청 최종 승인</b>
          <span>켜면 DA 승인 뒤 기관 담당자 승인을 거쳐 반영</span>
        </div>
        <div className="flex">
          <label className="flex">
            <input type="checkbox" id="fin-dict" disabled={locked} checked={cur.finalDict} onChange={(e) => edit({ finalDict: e.target.checked })} /> <span id="fin-dict-t">{finText(cur.finalDict, owners)}</span>
          </label>
        </div>
        <div className="aside">
          <span className="lastchg" data-last="결재선">
            {lastLine}
          </span>
          <span>저장하면 다음 신청부터 적용됩니다.</span>
          <span>진행 중인 결재는 신청 당시 결재선을 따릅니다.</span>
        </div>
      </div>
      <div className="set-row wide">
        <div className="l">
          <b>결재선 템플릿</b>
          <span>신청자는 단계를 지울 수 없고 참조자만 추가</span>
        </div>
        <div className="tl-cards">
          <div className="card">
            <div className="flex u-mb-8">
              <b>사전 신청</b>
              <span className="badge">등록·변경·미사용·삭제·후보 전환</span>
            </div>
            <div className="tline caption muted">
              <span>#</span>
              <span>단계</span>
              <span>승인 역할</span>
              <span>필수</span>
            </div>
            <div className="tline">
              <span className="mono">1</span>
              <span>DA 승인</span>
              <span>DA</span>
              <span className="badge b-success">필수</span>
            </div>
            <div className="tline">
              <span className="mono">2</span>
              <span>최종 승인</span>
              <span>기관 담당자</span>
              <span className="badge">위 토글</span>
            </div>
          </div>
          <div className="card">
            <div className="flex u-mb-8">
              <b>모델 확정</b>
              <span className="badge">시스템별 최종 승인 설정 적용</span>
            </div>
            <div className="tline">
              <span className="mono">1</span>
              <span>DA 승인</span>
              <span>DA</span>
              <span className="badge b-success">필수</span>
            </div>
            <div className="tline">
              <span className="mono">2</span>
              <span>최종 승인</span>
              <span>기관 담당자</span>
              <span className="badge">시스템 설정</span>
            </div>
            <div className="caption muted u-mt-8">신청 조건: 미준수 0건(사유 있는 예외 제외)</div>
          </div>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>자기 승인</b>
          <span>역할을 겸한 사용자(예: 모델러 · DA)가 자기 신청을 직접 승인할 수 있는지</span>
        </div>
        <div className="self-opt" role="radiogroup" aria-label="자기 승인">
          <label className="flex">
            <input type="radio" name="self-appr" id="self-on" value="1" disabled={locked} checked={cur.selfAppr} onChange={() => edit({ selfAppr: true })} />{' '}
            <span>
              <b>허용</b>(기본) — 사유 필수 · 자기 승인한 문서는 <b>최종 승인을 반드시 거침</b>(신청자 아닌 최종 승인자가 있을 때만) · 이력과 감사 로그에 ‘자기 승인’ 표시
            </span>
          </label>
          <label className="flex">
            <input type="radio" name="self-appr" id="self-off" value="0" disabled={locked} checked={!cur.selfAppr} onChange={() => edit({ selfAppr: false })} />{' '}
            <span>
              <b>비허용</b> — 자기 신청은 같은 단계의 다른 결재자가 승인(직무 분리) · 대기함에도 뜨지 않음
            </span>
          </label>
        </div>
        <div className="aside">
          <span className="lastchg" data-last="자기 승인">
            {lastSelf}
          </span>
          <span>결재함의 [자기 승인] 버튼이 이 설정을 따릅니다.</span>
          <a href="/audit">자기 승인 기록 → 감사 로그</a>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>운영 목표</b>
          <span>홈 현황·통계의 목표선과 ‘기한 넘김’ 기준</span>
        </div>
        <div>
          <div className="flex u-gap-16 u-wrap numrow">
            {OPS_GOAL_FIELDS.map((k) => {
              const id = GOAL_INPUT_ID[k];
              const e = opsGoalError(k, goal[k]);
              const [label, unit, lo, hi, rng] = k === 'goalPct' ? ['목표 준수율', '%', 50, 100, '허용 50~100 · 단위 %'] : ['결재 기한', '일', 1, 30, '허용 1~30 · 단위 일(달력 기준)'];
              return (
                <div className="numf" key={k}>
                  <label className="flex" htmlFor={id}>
                    {label}{' '}
                    <input
                      className="input mono n3"
                      id={id}
                      type="number"
                      min={lo}
                      max={hi}
                      step={1}
                      disabled={locked}
                      aria-describedby={`${id}-r ${id}-e`}
                      aria-invalid={e ? true : undefined}
                      value={goal[k]}
                      onChange={(ev) => edit({ [k]: ev.target.value })}
                    />
                    {unit}
                  </label>
                  <span className="rng" id={`${id}-r`}>
                    {rng}
                  </span>
                  <span className="ferr" id={`${id}-e`} role="alert">
                    {e ?? ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="aside">
          <span className="lastchg" data-last="운영 목표">
            {lastGoal}
          </span>
          {/* D-144 ⑥ · OpsGoalUpdate 계약: 저장 즉시 진행 중 문서 모두에 적용 — 목업 89줄(‘다음 신청부터 · 진행 중 기한은 그대로’)과 다르면 계약을 따른다(TP5005-02) */}
          <span>저장하면 바로 적용됩니다.</span>
          <span>진행 중인 결재도 새 결재 기한으로 ‘기한 넘김’을 다시 셉니다.</span>
          <a href="/">홈 현황에서 보기</a>
        </div>
      </div>
      <h3 className="set-sec">알림 · 연결</h3>
      <div className="set-row">
        <div className="l">
          <b>메일 알림</b>
          <span>결재선 담당자에게만 발송</span>
        </div>
        <div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="smtp-host">SMTP 서버</label>
              <input
                className="input mono"
                id="smtp-host"
                ref={mailRefs.server}
                value={mCur?.server ?? ''}
                disabled={!mCur || locked}
                aria-describedby={mq.error ? 'smtp-err' : undefined}
                onChange={(e) => editMail({ server: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="smtp-from">발신 주소</label>
              <input
                className="input mono"
                id="smtp-from"
                ref={mailRefs.from}
                value={mCur?.from ?? ''}
                disabled={!mCur || locked}
                aria-describedby={mq.error ? 'smtp-err' : undefined}
                onChange={(e) => editMail({ from: e.target.value })}
              />
            </div>
          </div>
          {mq.error && (
            <div className="caption muted u-mb-8" id="smtp-err">
              {failureSentence('메일 설정을 불러오지 못했습니다')}
            </div>
          )}
          <button
            type="button"
            className="btn sm"
            id="smtp-test"
            aria-disabled={!mBase || testing || undefined}
            aria-busy={testing || undefined}
            title={mBase ? undefined : '메일 설정을 불러오지 못해 보낼 수 없습니다'}
            onClick={() => void testMail()}
          >
            테스트 발송
          </button>
        </div>
        <div className="aside">
          <span>결재 요청은 지금 차례 결재자에게, 승인 · 반려 · 회수는 신청자와 앞 단계 결재자에게 보냅니다.</span>
          <span>참조 · 후보 · 재검토는 앱 알림만 보냅니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>도메인 그룹 · 분류</b>
          <span>사전 필터·도메인 신청·사전 엑셀 일괄에 쓰임</span>
        </div>
        <div>
          <a href="/domain-groups">표준 사전 › 도메인 그룹 · 분류에서 관리합니다</a>
        </div>
        <div className="aside">
          <span>그룹은 DA가 바로 저장합니다(사유 기록).</span>
          <span>분류는 결재를 거칩니다.</span>
        </div>
      </div>
      <div className={`setbar${n || saved || sync ? ' show' : ''}`} id="setbar" role="region" aria-label="저장하지 않은 변경">
        <span id="sb-msg" aria-live="polite">
          {rebasing ? (
            <span className="savest">
              <span className="sdot run" />
              최신 정책을 확인하는 중
            </span>
          ) : failed ? (
            <span className="savest">
              <span className="sdot err" />
              {failureSentence('최신 정책을 확인하지 못했습니다')}
            </span>
          ) : n ? (
            <span className="savest">
              <span className="sdot run" />
              저장하지 않은 변경 <b className="mono">{n}</b>건 · 기관
            </span>
          ) : saved ? (
            <span className="savest">
              <span className="sdot ok" />
              저장됨 · {saved}
            </span>
          ) : null}
        </span>
        {n > 0 && (
          <span className="u-rel">
            <button type="button" className="btn ghost sm" id="sb-diff" ref={diffRef} aria-expanded={pop} aria-controls="sb-pop" onClick={() => setPop(!pop)}>
              변경 보기
            </button>
            <div className={`menu sb-pop${pop ? ' open' : ''}`} id="sb-pop" role="dialog" aria-label="저장하지 않은 변경" tabIndex={-1} hidden={!pop}>
              {pop && (
                <>
                  <div className="caption muted u-mb-8">저장하지 않은 변경 {diffLines.length}건</div>
                  <ul className="sb-list">
                    {diffLines.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </span>
        )}
        <span className="grow" />
        {failed && (
          <button type="button" className="btn" id="sb-retry" onClick={() => void resync(failed.base, failed.mine)}>
            다시 시도
          </button>
        )}
        {n > 0 && (
          <>
            <button
              type="button"
              className="btn"
              id="sb-revert"
              title="저장하지 않은 변경을 마지막 저장값으로 되돌립니다"
              disabled={locked}
              onClick={() => {
                if (locked) return;
                setDraft(null);
                setInfo(null);
                setMail(null);
                setPop(false);
                toast('마지막 저장값으로 되돌렸습니다', 'info');
              }}
            >
              되돌리기
            </button>
            <button type="button" className="btn primary" id="sb-save" disabled={locked} onClick={start}>
              저장
            </button>
          </>
        )}
      </div>
      {asking && (
        <ReasonDialog
          kind={asking.kind}
          hint={asking.kind === 'loose' ? looseHint(asking.what) : undefined}
          busy={busy || checking}
          onOk={(w) => {
            // 쓰기 직전에 사용자를 다시 확인한다 — 사유 창을 연 뒤 다른 탭에서 계정이 바뀌었을 수 있다(TP4G6S7-01). 바뀌었으면 창 · 사유 · 편집값은 그대로
            const keys = asking.kind === 'loose' ? asking.keys : [];
            void (async () => {
              if (await confirmUser()) await save(w, keys);
            })();
          }}
          onClose={() => {
            if (asking.kind === 'loose') {
              // D-132 ③ — 나머지도 보내지 않고 저장 바에 남긴다. 남은 수를 함께 알린다(TP4103-01)
              const rest = dropLoose(draft, asking.keys);
              toast(looseCanceledText(orgDirtyN(p, rest) + infoN), 'info');
              setDraft(rest);
            }
            setAsking(null);
          }}
        />
      )}
    </div>
  );
}
