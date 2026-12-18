/**
 * 시스템 홈 업무 영역 정리(T-P6-402 · D-094) — 목업 docs/ux/mockups/system.html(⋯ amenu 184 ~ 192 · 옮기기 · 복제 200 ~ 219 · 사용 중지 · 삭제 220 ~ 233 ·
 * 요청 234 ~ 244 · 보관함 269 ~ 300 · 모두 옮기기 · 복제 301 ~ 344). 문구 · 판정은 areaLife.ts, API는 api-client(T-P6-101 계약 · 202 구현)만.
 * - 권한(R-17): 옮기기 · 복제 · 사용 중지 · 삭제 · 되살리기 · 영구 삭제 · 모두 처리 = area.manage(Admin) — 없으면 숨김. 모델러(Admin 아님)는 [Admin에게 요청].
 *   지금만 못 함(결재 중 · 담당 밖)은 흐리게 + 이유(aria-describedby). 실행 직전 사용자 다시 확인(checkUser — 다른 탭에서 바뀜), 서버도 다시 판정(409 · 403).
 * - 503 area_doc_pending: 실행 전 막힘(D-185 포트 미구성 문구)이면 아무것도 바뀌지 않았다고 알리고 창 · 입력을 그대로 둔다(버튼 다시 켬).
 *   그 밖(결과 확인 대기 TP6303-02 · 근거 없음)은 결과 불명 — 옮기기 · 복제는 창을 닫고 목록을 다시 읽으며, 모두 처리는 확인 단계 · 계획을 그대로 둔 채 실행을 잠근다(TP6402-04).
 * - 옮기기 · 복제 실행은 고른 대상 = 미리보기 응답 대상일 때만(TP6402-05).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { Area, AreaArchiveItem, AreaBulkPlan, AreaBulkResult, AreaCleanupPreview, AreaMovePreview, Me, System } from '@neodb/api-client';
import { canUser } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { canNow, meToActor, rulesCtxFor } from '../../session/access';
import { checkUser, USER_UNKNOWN } from '../../session/userCheck';
import { authRedirect } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { useIdempotency } from '../../lib/idempotency';
import { Icon } from '../../shell/icons';
import { Reason } from '../../shell/Reason';
import { useToast, type ToastType } from '../../shell/Toast';
import { FormDialog } from './FormDialog';
import { areasKey } from './useCatalog';
import {
  ADMIN_ONLY,
  ARCH_DEL_NOTE,
  ARCH_EMPTY,
  CONFIRM_REQUIRED,
  LIFE_FAIL,
  MOVE_OPEN_FAIL,
  LIFE_ROLE_CHANGED,
  NOT_SCOPE_REQ,
  NO_TARGET,
  REVIEW_BLOCK,
  REVIEW_REQ_BLOCK,
  WHY_REQUIRED,
  archNext,
  archStamp,
  archSummary,
  archSysWhy,
  isSysBlocked,
  blockedTypeLine,
  bulkActionText,
  bulkHead,
  bulkLeftText,
  bulkOwnersText,
  bulkRefText,
  bulkRenameText,
  bulkWarn,
  cloneDoneText,
  cloneDupText,
  cloneWhyText,
  daysUntil,
  deleteDoneText,
  guessHistory,
  historyFacts,
  lifeFail,
  moveDoneText,
  moveTitle,
  offDoneText,
  offItemText,
  offTitle,
  purgeBody,
  purgeDoneText,
  refLines,
  reqBody,
  reqDoneText,
  reqItemText,
  reqTitle,
  restoreDoneText,
  reviveDoneText,
  targetsInOrder,
  typeLine,
  versionLine,
  type LifeAct,
  type LifeFailure,
} from './areaLife';

/** 정리가 끝났을 때 — 목록 다시 읽기 · 알림 · 보관함 열기(목업 reload + dbm-open-arch) */
export type LifeDone = (msg: string, tone: ToastType, arch?: 'all' | 'del') => void;
/** 복제 직후 원본 사용 중지 창에 넘기는 것(목업 dbm-after-copy) */
export type AfterCopy = { cloneId: string; name: string; sysName: string };

const menuBtnOf = (areaId: string) => document.querySelector<HTMLElement>(`#area-${CSS.escape(areaId)} [data-menu-btn]`);

/** 실행 직전 사용자 확인 · 실패 처리 공용 */
function useLifeRun() {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const toLogin = (r: { status: number; error: { code: string; message: string; detail?: unknown } } | undefined) => {
    const to = r && authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
    void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
  };
  /**
   * 다른 탭에서 사용자가 바뀌었으면 막는다(목업 areaWhyLive · liveOk). bulk = 지금 계정에 설정 권한이 없으면 ‘Admin만 할 수 있습니다’.
   * manage = 같은 계정이어도 지금(최신) 역할에 area.manage가 없으면 ‘권한이 바뀌었습니다’(BH-system-069 실행 직전 역할 재판정 — TP6410-02)
   */
  const guard = async (bulk = false, manage = false): Promise<boolean> => {
    const who = await checkUser(api, me);
    if (who.kind === 'same') {
      if (!manage || lifeRole(who.now, today).admin) return true;
      toast(LIFE_ROLE_CHANGED, 'danger');
      return false;
    }
    if (who.kind === 'session') toLogin(who);
    else if (who.kind === 'other') toast(bulk && !canNow(who.now, 'settings', today) ? ADMIN_ONLY : LIFE_ROLE_CHANGED, 'danger');
    else toast(USER_UNKNOWN, 'danger');
    return false;
  };
  /** 실패 → 세션이면 로그인으로, 행위자 거절은 셸이 안내, 나머지는 호출한 곳이 처리 */
  const fail = (r: Parameters<typeof lifeFail>[0], act: LifeAct): LifeFailure | null => {
    const f = lifeFail(r, act);
    if (f.kind === 'session') {
      toLogin(r);
      return null;
    }
    if (f.kind === 'actor') return null;
    return f;
  };
  return { api, me, today, toast, guard, fail };
}

/** 창이 열려 있는 동안만 true */
function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}

/** 결재 중 등 막힘 배너(목업 blocked) — ‘결재’가 들어가면 결재함 링크 */
function Blocked({ text }: { text: string }) {
  return (
    <div className="banner warning u-mb-8">
      <Icon name="warn" />
      <div>
        {text}
        {/결재/.test(text) && (
          <>
            {' '}
            <Link to="/approvals">
              결재함 열기
              <Icon name="ext" size={12} />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- ⋯ 메뉴의 정리 항목 ---------- */
export type LifeMenuAct = { kind: 'move'; id: string } | { kind: 'off'; id: string } | { kind: 'req'; id: string; hist: boolean };

/** 지금 계정의 정리 역할 — admin = area.manage(직접 정리), req = Admin 아닌 모델러(요청) */
export function lifeRole(me: Me, today: string): { admin: boolean; req: boolean } {
  const actor = meToActor(me);
  const admin = canUser(rulesCtxFor(actor, today), actor, 'area.manage');
  return { admin, req: !admin && actor.roles.includes('modeler') };
}
/** 요청 항목 흐리게 이유(목업 reqWhy) */
export function reqWhyOf(me: Me, today: string, area: Area, system: System): string {
  const actor = meToActor(me);
  if (!canUser(rulesCtxFor(actor, today), actor, 'model.edit', { system: system.code })) return NOT_SCOPE_REQ;
  return area.version.state === 'review' ? REVIEW_REQ_BLOCK : '';
}

function useCleanupPreview(area: Area, system: System, enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: [...areasKey(system.code), 'cleanup', area.id, area.rev],
    enabled,
    retry: false,
    staleTime: 10_000,
    queryFn: async ({ signal }): Promise<AreaCleanupPreview | null> => {
      const r = await api.call('areasCleanupPreview', { path: { areaId: area.id }, signal });
      return r.ok ? r.data : null;
    },
  });
}

/** 메뉴 항목들(메뉴가 열려 있을 때만 그린다) — Admin은 정리 미리보기로 사용 중지/삭제를 고른다 */
export function LifeMenuItems({ area, system, close, onAct }: { area: Area; system: System; close: () => void; onAct: (a: LifeMenuAct) => void }) {
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const id = useId();
  const role = lifeRole(me, today);
  const pv = useCleanupPreview(area, system, role.admin);
  if (!role.admin && !role.req) return null;
  const p = pv.data ?? null;
  const hist = p ? p.kind === 'off' : guessHistory(area);
  const dimClick = (why: string) => {
    close();
    toast(why, 'info');
    menuBtnOf(area.id)?.focus();
  };
  if (role.admin) {
    const wo = area.version.state === 'review' || p?.deny?.reason === 'review' ? REVIEW_BLOCK : '';
    return (
      <>
        <button
          type="button"
          className="mi"
          role="menuitem"
          data-aact="move"
          onClick={() => {
            close();
            onAct({ kind: 'move', id: area.id });
          }}
        >
          <Icon name="ext" size={14} />
          다른 시스템으로 옮기기 · 복제
        </button>
        <div className="sep" />
        <button
          type="button"
          className={`mi${wo ? ' dim' : ''}`}
          role="menuitem"
          data-aact="off"
          aria-disabled={wo ? 'true' : undefined}
          aria-describedby={wo ? `${id}-off` : undefined}
          title={wo || undefined}
          onClick={() => {
            if (wo) return dimClick(wo);
            close();
            onAct({ kind: 'off', id: area.id });
          }}
        >
          <Icon name="x" size={14} />
          {offItemText(hist)}
        </button>
        {wo && <Reason id={`${id}-off`} text={wo} />}
      </>
    );
  }
  const wr = reqWhyOf(me, today, area, system);
  return (
    <>
      <div className="sep" />
      <button
        type="button"
        className={`mi${wr ? ' dim' : ''}`}
        role="menuitem"
        data-aact="req"
        aria-disabled={wr ? 'true' : undefined}
        aria-describedby={wr ? `${id}-req` : undefined}
        title={wr || undefined}
        onClick={() => {
          if (wr) return dimClick(wr);
          close();
          onAct({ kind: 'req', id: area.id, hist });
        }}
      >
        <Icon name="warn" size={14} />
        {reqItemText(hist)}
      </button>
      {wr && <Reason id={`${id}-req`} text={wr} />}
    </>
  );
}

/* ---------- 다른 시스템으로 옮기기 · 복제 ---------- */
export function MoveDialog({ area, system, systems, onClose, onCloned, onDone }: { area: Area; system: System; systems: System[] | undefined; onClose: () => void; onCloned: (a: AfterCopy) => void; onDone: LifeDone }) {
  const { api, toast, guard, fail } = useLifeRun();
  const idem = useIdempotency();
  const alive = useAlive();
  const [target, setTarget] = useState<string | null>(null);
  const q = useQuery({
    queryKey: [...areasKey(system.code), 'move-preview', area.id, target ?? ''],
    retry: false,
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<AreaMovePreview> => {
      const r = await api.call('areasMovePreview', { path: { areaId: area.id }, query: target ? { target } : {}, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data;
    },
  });
  // 대상 시스템의 영역 이름(창을 연 · 대상을 고른 때 — 목업 areaNameTaken은 그때의 목록) — 복제본 이름 겹침을 먼저 알린다(BH-system-042)
  const t = target ?? q.data?.target ?? null;
  const snap = useQuery({
    queryKey: ['catalog', 'move-target-names', area.id, t ?? ''],
    enabled: !!t && q.data?.mode === 'clone',
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<string[] | null> => {
      const r = await api.call('areasList', { path: { code: t! }, query: { limit: 200 }, signal });
      return r.ok ? r.data.items.map((x) => x.name) : null;
    },
  });
  const [name, setName] = useState(area.name);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState('');
  useEffect(() => {
    if (q.isError) {
      toast(MOVE_OPEN_FAIL, 'danger');
      onClose();
    }
  }, [q.isError, toast, onClose]);
  const p = q.data;
  if (!p) return null;
  const mode = p.mode;
  const list = targetsInOrder(p.targets);
  const tSys = list.find((x) => x.code === t) ?? null;
  const schemaOf = (code: string) => systems?.find((s) => s.code === code)?.schema;
  const deny = p.deny;
  const nameHit = deny?.reason === 'name_taken_move';
  const bannerText = blocked || (deny && !nameHit && deny.reason !== 'no_target' ? deny.msg : '');
  const noTarget = !list.length;
  // (TP6402-05) 대상을 바꾼 직후 keepPreviousData로 이전 대상의 미리보기(타입 변환 · 참조 · 막힘)가 남는다 — 응답 대상 = 고른 대상일 때만 실행
  const stale = !!target && p.target !== target;
  const disabled = busy || stale || !!bannerText || noTarget || nameHit || !t;
  const label = mode === 'clone' ? '복제' : '옮기기';
  const focusId = bannerText || noTarget ? 'am-cancel' : 'am-sys';
  const go = async () => {
    if (disabled || !t || !tSys) return;
    setBusy(true);
    const ok = await guard();
    if (!alive.current) return;
    if (!ok) return void setBusy(false);
    if (mode === 'clone') {
      const nm = name.trim() || area.name;
      if (snap.data?.includes(nm)) {
        setBusy(false);
        setErr(cloneDupText(tSys.name));
        document.getElementById('am-name')?.focus();
        return;
      }
      const r = await api.call('areasClone', { path: { areaId: area.id }, body: { target: t, name: nm }, headers: { 'Idempotency-Key': idem.key(JSON.stringify([area.id, t, nm])), 'If-Match': String(p.rev) } });
      if (!r.ok) idem.settle(r);
      if (!alive.current) return;
      setBusy(false);
      if (r.ok) {
        toast(cloneDoneText(tSys.name, nm, r.data.converted, r.data.dropped), 'success');
        onCloned({ cloneId: r.data.cloneId, name: nm, sysName: tSys.name });
        return;
      }
      return void show(fail(r, 'clone'));
    }
    const r = await api.call('areasMove', { path: { areaId: area.id }, body: { target: t }, headers: { 'If-Match': String(p.rev) } });
    if (!alive.current) return;
    setBusy(false);
    if (r.ok) return onDone(moveDoneText(area.name, tSys.name, r.data.converted), 'success');
    show(fail(r, 'move'));
  };
  const show = (f: LifeFailure | null) => {
    if (!f) return;
    if (f.kind === 'blocked') setBlocked(f.text);
    else if (f.kind === 'field') {
      setErr(f.text);
      document.getElementById('am-name')?.focus();
    } else if (f.kind === 'toast') toast(f.text, 'danger');
    // 결과 불명 — 바뀌었을 수 있으니 같은 미리보기로 다시 실행하게 두지 않는다: 창을 닫고 목록을 다시 읽으며 결과 확인을 안내
    else if (f.kind === 'unsettled') onDone(f.text, 'info');
  };
  const refs = refLines(p);
  return (
    <FormDialog
      id="mo-amove"
      title={moveTitle(mode)}
      focusId={focusId}
      backTo={`#area-${CSS.escape(area.id)} [data-menu-btn]`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" id="am-cancel" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="am-go" disabled={disabled} onClick={() => void go()}>
            {label}
          </button>
        </>
      }
    >
      <div id="am-why">
        {bannerText ? (
          <Blocked text={bannerText} />
        ) : mode === 'clone' ? (
          <div className="banner info u-mb-8">
            <Icon name="info" />
            <div>
              <b>확정본 · 결재 이력이 있어 옮길 수 없습니다.</b> 대상 시스템에 <b>새 업무 영역(v1 작업 중)</b>으로 복제하고, 원본은 이력과 함께 남깁니다. 복제가 끝나면 원본 [사용 중지] 창이 바로 열립니다.
            </div>
          </div>
        ) : (
          <div className="caption muted u-mb-8">확정본 · 결재 이력이 없어 영역을 그대로 옮깁니다.</div>
        )}
      </div>
      <div className="field">
        <label htmlFor="am-sys">대상 시스템</label>
        <select
          className="input"
          id="am-sys"
          value={t ?? ''}
          onChange={(e) => {
            setTarget(e.target.value);
            setErr('');
          }}
        >
          {noTarget ? (
            <option value="">{NO_TARGET}</option>
          ) : (
            list.map((s) => (
              <option key={s.code} value={s.code}>
                {[s.name, s.dbms, schemaOf(s.code)].filter(Boolean).join(' · ')}
              </option>
            ))
          )}
        </select>
      </div>
      {mode === 'clone' && (
        <div className="field" id="am-name-f">
          <label htmlFor="am-name">복제본 이름</label>
          <input
            className="input"
            id="am-name"
            value={name}
            aria-invalid={err ? true : undefined}
            aria-describedby="am-name-e"
            onChange={(e) => {
              setName(e.target.value);
              setErr('');
            }}
          />
          <div className="caption u-danger" id="am-name-e">
            {err}
          </div>
        </div>
      )}
      <div id="am-impact" className="caption" aria-busy={q.isFetching || undefined}>
        {!tSys ? (
          <>
            옮길 시스템이 없습니다 — <Link to="/settings#sys">설정 › 시스템</Link>에서 먼저 등록하세요.
          </>
        ) : (
          <ul style={{ margin: '8px 0 0', paddingLeft: 16, lineHeight: '20px' }}>
            <li>{typeLine(p.typeChanges, tSys.dbms)} · 이름은 대상 시스템의 명명 템플릿으로 다음 DDL부터 만듭니다</li>
            {p.typeBlocked.length > 0 && (
              <li className="u-danger">
                {blockedTypeLine(p.typeBlocked, tSys.name)}
                <Link to={`/datatypes?sys=${encodeURIComponent(tSys.code)}#map`}>{tSys.name} 매핑</Link>
              </li>
            )}
            {refs.map((x) => (
              <li key={x.text} className={x.danger ? 'u-danger' : undefined}>
                {x.text}
              </li>
            ))}
            {nameHit && <li className="u-danger">{deny?.msg}</li>}
            {p.noModeler && (
              <li className="u-danger">
                {tSys.name}을(를) 맡은 모델러가 없습니다 — 옮긴 뒤 <Link to="/settings#users">설정 › 사용자 · 역할</Link>에서 담당 시스템을 지정하세요
              </li>
            )}
            <li>{versionLine(mode)}</li>
          </ul>
        )}
      </div>
    </FormDialog>
  );
}

/* ---------- 사용 중지 · 삭제(30일 보관) ---------- */
export function OffDialog({ area, system, after, onClose, onDone }: { area: Area; system: System; after?: AfterCopy; onClose: () => void; onDone: LifeDone }) {
  const { api, toast, guard, fail } = useLifeRun();
  const alive = useAlive();
  const pv = useCleanupPreview(area, system, true);
  const [why, setWhy] = useState(after ? cloneWhyText(after.sysName, after.name) : '');
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState('');
  const missing = pv.isSuccess && !pv.data;
  useEffect(() => {
    if (missing) {
      toast(LIFE_FAIL.delete, 'danger');
      onClose();
    }
  }, [missing, toast, onClose]);
  const p = pv.data;
  if (!p) return null;
  const hist = p.kind === 'off';
  const banner = blocked || (p.deny?.reason === 'review' ? p.deny.msg : '');
  const go = async () => {
    if (busy || banner) return;
    const w = why.trim();
    if (hist && !w) {
      setErr(true);
      document.getElementById('ao-why')?.focus();
      toast(WHY_REQUIRED, 'danger');
      return;
    }
    setBusy(true);
    const ok = await guard();
    if (!alive.current) return;
    if (!ok) return void setBusy(false);
    const r = await api.call('areasCleanup', { path: { areaId: area.id }, body: { kind: p.kind, why: w }, headers: { 'If-Match': String(p.rev) } });
    if (!alive.current) return;
    setBusy(false);
    if (r.ok) return onDone(hist ? offDoneText(area.name) : deleteDoneText(area.name, r.data.purgeDate ?? p.purgeDate), 'info', hist ? 'all' : 'del');
    const f = fail(r, hist ? 'off' : 'delete');
    if (!f) return;
    if (f.kind === 'blocked') setBlocked(f.text);
    else if (f.kind === 'field') {
      setErr(true);
      document.getElementById('ao-why')?.focus();
      toast(f.text, 'danger');
    } else if (f.kind === 'toast') toast(f.text, 'danger');
    else if (f.kind === 'unsettled') onDone(f.text, 'info');
  };
  return (
    <FormDialog
      id="mo-aoff"
      title={offTitle(area.name, hist)}
      focusId={banner || !hist ? 'ao-cancel' : 'ao-why'}
      backTo={`#area-${CSS.escape(area.id)} [data-menu-btn]`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" id="ao-cancel" onClick={onClose}>
            취소
          </button>
          <button type="button" className={hist ? 'btn primary' : 'btn danger'} id="ao-go" disabled={busy || !!banner} onClick={() => void go()}>
            {hist ? '사용 중지' : '삭제(30일 보관)'}
          </button>
        </>
      }
    >
      <div id="ao-body">
        {banner ? (
          <Blocked text={banner} />
        ) : (
          <>
            {after && (
              <div className="banner info u-mb-8">
                <Icon name="check" />
                <div>
                  <b>{after.sysName}</b>에 복제본 ‘{after.name}’을(를) 만들었습니다.{' '}
                  <Link to={`/model?area=${encodeURIComponent(after.cloneId)}`}>
                    복제본 열기
                    <Icon name="ext" size={12} />
                  </Link>
                  <br />
                  원본을 정리하려면 아래에서 사용 중지합니다.
                </div>
              </div>
            )}
            {hist ? (
              <div className="caption u-lh-20">
                이력이 있어 삭제할 수 없습니다({historyFacts(p.use, area.version.baseVer)}). <b>사용 중지</b>하면 트리 · 시스템 홈에서 숨고, 이력과 결재 기록은 그대로 남습니다. 아래 ‘보관함’에서 언제든 다시 쓸 수 있습니다.
                {p.use.refBy.length > 0 && (
                  <>
                    <br />
                    참조하는 영역({p.use.refBy.join(', ')})의 참조는 마지막 확정본 기준으로 그대로 남습니다.
                  </>
                )}
              </div>
            ) : (
              <div className="banner warning">
                <Icon name="warn" />
                <div>
                  확정본 · 결재 문서 · 참조가 없어 삭제할 수 있습니다. 삭제하면 트리 · 시스템 홈에서 사라지고, <b>보관함 › 삭제된 영역에 30일 동안</b> 엔터티 {p.use.ents}개와 함께 남습니다. 그동안은 [되살리기]로 그대로 되돌릴 수 있고, <b>{p.purgeDate}</b>에 자동으로 영구 삭제됩니다. 감사 로그에 남습니다.
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {!banner && (
        <div className="field" id="ao-why-f">
          <label htmlFor="ao-why">{hist ? '사유 *' : '사유(선택)'}</label>
          <textarea
            className="input"
            id="ao-why"
            rows={2}
            placeholder="예: 중복으로 만듦 — 인사관리 영역으로 합침"
            value={why}
            aria-invalid={err ? true : undefined}
            onChange={(e) => {
              setWhy(e.target.value);
              setErr(false);
            }}
          />
        </div>
      )}
    </FormDialog>
  );
}

/* ---------- Admin에게 정리 요청(W-7) ---------- */
export function RequestDialog({ area, hist, onClose }: { area: Area; hist: boolean; onClose: () => void }) {
  const { api, toast, guard, fail } = useLifeRun();
  const alive = useAlive();
  const [why, setWhy] = useState('');
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    const w = why.trim();
    if (!w) {
      setErr(true);
      document.getElementById('ar-why')?.focus();
      toast(WHY_REQUIRED, 'danger');
      return;
    }
    setBusy(true);
    const ok = await guard();
    if (!alive.current) return;
    if (!ok) return void setBusy(false);
    const r = await api.call('areasCleanupRequest', { path: { areaId: area.id }, body: { why: w } });
    if (!alive.current) return;
    setBusy(false);
    if (r.ok) {
      onClose();
      toast(reqDoneText(area.name, r.data.kind), 'success');
      return;
    }
    const f = fail(r, 'request');
    if (f && f.kind !== 'session' && f.kind !== 'actor') toast(f.text, 'danger');
  };
  return (
    <FormDialog
      id="mo-areq"
      title={reqTitle(area.name, hist)}
      focusId="ar-why"
      backTo={`#area-${CSS.escape(area.id)} [data-menu-btn]`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="ar-go" disabled={busy} onClick={() => void go()}>
            요청 보내기
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-8">{reqBody(hist)}</div>
      <div className="field">
        <label htmlFor="ar-why">요청 사유</label>
        <textarea
          className="input"
          id="ar-why"
          rows={2}
          value={why}
          aria-invalid={err ? true : undefined}
          onChange={(e) => {
            setWhy(e.target.value);
            setErr(false);
          }}
        />
      </div>
    </FormDialog>
  );
}

/* ---------- 영구 삭제(두 번 확인) ---------- */
export function PurgeDialog({ item, onClose, onDone }: { item: AreaArchiveItem; onClose: () => void; onDone: LifeDone }) {
  const { api, today, toast, guard, fail } = useLifeRun();
  const alive = useAlive();
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pv = useQuery({
    queryKey: ['catalog', 'purge-preview', item.id, item.rev],
    retry: false,
    queryFn: async ({ signal }): Promise<AreaCleanupPreview | null> => {
      const r = await api.call('areasCleanupPreview', { path: { areaId: item.id }, signal });
      return r.ok ? r.data : null;
    },
  });
  const deny = pv.data?.deny?.reason === 'review' ? pv.data.deny.msg : '';
  const body = purgeBody(pv.data ? pv.data.use.ents : null, item.purgeDate, daysUntil(item.purgeDate, today));
  const go = async () => {
    if (busy || deny) return;
    if (!ok) {
      setErr(CONFIRM_REQUIRED);
      document.getElementById('ap-ok')?.focus();
      return;
    }
    setBusy(true);
    const okUser = await guard();
    if (!alive.current) return;
    if (!okUser) return void setBusy(false);
    const r = await api.call('areasPurge', { path: { areaId: item.id }, body: { confirm: true }, headers: { 'If-Match': String(item.rev) } });
    if (!alive.current) return;
    setBusy(false);
    if (r.ok) return onDone(purgeDoneText(item.name), 'info', 'del');
    const f = fail(r, 'purge');
    if (!f) return;
    if (f.kind === 'field') {
      setErr(f.text);
      document.getElementById('ap-ok')?.focus();
    } else if (f.kind === 'toast' || f.kind === 'blocked') toast(f.text, 'danger');
    else if (f.kind === 'unsettled') onDone(f.text, 'info', 'del');
  };
  return (
    <FormDialog
      id="mo-apurge"
      title={`‘${item.name}’ 영구 삭제`}
      focusId="ap-cancel"
      backTo={`#arch-${CSS.escape(item.id)} [data-purge]`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" id="ap-cancel" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn danger" id="ap-go" disabled={busy || !!deny} onClick={() => void go()}>
            영구 삭제
          </button>
        </>
      }
    >
      <div id="ap-body">
        {deny ? (
          <div className="banner warning">
            <Icon name="warn" />
            <div>{deny}</div>
          </div>
        ) : (
          <div className="banner danger">
            <Icon name="err" />
            <div>
              <b>{body.head}</b>
              {body.rest}
            </div>
          </div>
        )}
      </div>
      <label className="flex u-mt-8">
        <input
          type="checkbox"
          id="ap-ok"
          aria-describedby="ap-e"
          checked={ok}
          onChange={(e) => {
            setOk(e.target.checked);
            if (e.target.checked) setErr('');
          }}
        />{' '}
        되돌릴 수 없다는 것을 확인했습니다
      </label>
      <div className="caption u-danger" id="ap-e" role="alert">
        {err}
      </div>
    </FormDialog>
  );
}

/* ---------- 보관함 ---------- */
export type ArchFilter = 'all' | 'off' | 'del';
export function Archive({
  system,
  open,
  setOpen,
  filter,
  setFilter,
  onPurge,
  onDone,
}: {
  system: System;
  open: boolean;
  setOpen: (v: boolean) => void;
  filter: ArchFilter;
  setFilter: (v: ArchFilter) => void;
  onPurge: (item: AreaArchiveItem) => void;
  onDone: LifeDone;
}) {
  const { api, me, today, toast, guard, fail } = useLifeRun();
  const role = lifeRole(me, today);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: [...areasKey(system.code), 'archive'],
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('areasArchive', { path: { code: system.code }, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data;
    },
  });
  const offs = q.data?.off ?? [];
  const dels = (q.data?.deleted ?? []).filter((x) => !x.expired || role.admin);
  const all = [...offs, ...dels];
  const list = filter === 'off' ? offs : filter === 'del' ? dels : all;
  const next = archNext(role.admin, actorIsModeler(me));
  // F-1904 · D-196: 시스템이 사용 중지 · 삭제면 [다시 사용] · [되살리기]는 흐리게 + 이유(목업 system.html sysDim — 권한 없는 사용자는 숨김 그대로)
  const sysWhy = (act: 'restore' | 'revive') => archSysWhy(q.data?.system, act);
  const run = async (item: AreaArchiveItem, act: 'restore' | 'revive') => {
    if (busy) return;
    setBusy(true);
    try {
      // 권한 판정이 먼저(D-196 · BH-system-069) — 세션 · 계정 · 최신 역할(area.manage)을 확인한 뒤에야 시스템 상태 이유(흐린 버튼)를 알린다(TP6410-02)
      if (!(await guard(false, true))) return;
      const w = sysWhy(act);
      if (w) return toast(w, 'danger');
      const r = act === 'restore' ? await api.call('areasRestore', { path: { areaId: item.id }, headers: { 'If-Match': String(item.rev) } }) : await api.call('areasRevive', { path: { areaId: item.id }, headers: { 'If-Match': String(item.rev) } });
      if (r.ok) return onDone(act === 'restore' ? restoreDoneText(item.name) : reviveDoneText(item.name), 'success');
      // 열어 둔 사이 시스템이 꺼짐 — 서버 문구로 알리고 보관함을 다시 읽어 흐리게
      if (isSysBlocked(r)) void q.refetch();
      const f = fail(r, act);
      if (f && (f.kind === 'toast' || f.kind === 'blocked' || f.kind === 'field')) toast(f.text, 'danger');
      else if (f?.kind === 'unsettled') onDone(f.text, 'info');
    } finally {
      setBusy(false);
    }
  };
  const ver = (x: AreaArchiveItem) => <td className="mono">v{x.ver}</td>;
  const who = (x: AreaArchiveItem) => <td className="caption">{[x.byName ?? '', archStamp(x.at)].join(' · ')}</td>;
  const desc = (x: AreaArchiveItem) => (x.description ? <div className="caption muted">{x.description}</div> : null);
  /** 다시 사용 · 되살리기 버튼(흐리게 + 이유 — 목업 sysDim: class disabled · aria-disabled · title · aria-describedby → sr-only 이유) */
  const lifeBtn = (x: AreaArchiveItem, act: 'restore' | 'revive', label: ReactNode) => {
    const w = sysWhy(act);
    const wid = `why-${act}-${x.id}`;
    const data = act === 'restore' ? { 'data-restore': x.id } : { 'data-revive': x.id };
    return (
      <>
        <button
          type="button"
          className={w ? 'btn sm disabled' : 'btn sm'}
          {...data}
          aria-disabled={w ? true : undefined}
          title={w || undefined}
          aria-describedby={w ? wid : undefined}
          disabled={busy}
          onClick={() => void run(x, act)}
        >
          {label}
        </button>
        {w ? (
          <span className="sr-only" id={wid}>
            {w}
          </span>
        ) : null}
      </>
    );
  };
  return (
    <details className="u-mt-16" id="arch" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="caption">{archSummary(all.length)}</summary>
      <div className="seg u-mt-8" role="group" aria-label="보관함 보기" id="arch-f">
        {(
          [
            ['all', '전체', all.length],
            ['off', '사용 중지', offs.length],
            ['del', '삭제된 영역', dels.length],
          ] as const
        ).map(([k, t, n]) => (
          <button key={k} type="button" data-af={k} className={filter === k ? 'on' : undefined} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {t}
            <span className="n">{q.data ? n : ''}</span>
          </button>
        ))}
      </div>
      <div id="arch-empty">
        {q.data && !list.length ? (
          <div className="empty u-mt-8">
            <div className="ill">
              <Icon name="x" size={24} />
            </div>
            <b>{ARCH_EMPTY[filter][0]}</b>
            <div className="caption muted">
              {ARCH_EMPTY[filter][1]}
              {next ? ` ${next}` : ''}
            </div>
          </div>
        ) : list.length && filter !== 'off' && dels.length ? (
          <div className="caption muted u-mt-8">{ARCH_DEL_NOTE}</div>
        ) : null}
      </div>
      {list.length > 0 && (
        <table className="tbl u-mt-8" id="arch-tbl">
          <thead>
            <tr>
              <th>업무 영역</th>
              <th>상태</th>
              <th>버전</th>
              <th>사유</th>
              <th>처리</th>
              <th>
                <span className="sr-only">관리</span>
              </th>
            </tr>
          </thead>
          <tbody id="arch-body">
            {list.map((x) =>
              x.state === 'deleted' ? (
                <tr key={x.id} id={`arch-${x.id}`}>
                  <td>
                    <b>{x.name}</b>
                    {desc(x)}
                  </td>
                  <td>
                    <span className="badge b-danger">삭제됨</span>
                    <div className="caption muted" title={x.purgeDate ? `${x.purgeDate}에 자동 영구 삭제` : undefined}>
                      {[x.leftText ?? '', x.purgeDate ?? ''].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  {ver(x)}
                  <td>{x.why || <span className="faint">—</span>}</td>
                  {who(x)}
                  <td className="u-nowrap">
                    {role.admin && (
                      <>
                        {lifeBtn(
                          x,
                          'revive',
                          <>
                            <Icon name="refresh" size={14} />
                            되살리기
                          </>,
                        )}{' '}
                        <button type="button" className="btn sm danger" data-purge={x.id} onClick={() => onPurge(x)}>
                          영구 삭제
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ) : (
                <tr key={x.id} id={`arch-${x.id}`}>
                  <td>
                    <Link to={`/model?area=${encodeURIComponent(x.id)}`}>
                      <b>{x.name}</b>
                    </Link>
                    {desc(x)}
                  </td>
                  <td>
                    <span className="badge">사용 중지</span>
                  </td>
                  {ver(x)}
                  <td>{x.why}</td>
                  {who(x)}
                  <td>
                    {role.admin && lifeBtn(x, 'restore', '다시 사용')}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}
    </details>
  );
}
const actorIsModeler = (me: Me) => meToActor(me).roles.includes('modeler');

/* ---------- 사용 중인 영역 모두 옮기기 · 복제 ---------- */
/** 머리 버튼 표시(BH-system-008) — 설정 · area.manage 가진 Admin + 사용 중 영역 + 다른 사용 시스템 */
export function bulkVisible(me: Me, today: string, liveAreas: number, systems: readonly Pick<System, 'code'>[] | undefined, code: string): boolean {
  return canNow(me, 'settings', today) && lifeRole(me, today).admin && liveAreas > 0 && !!systems?.some((s) => s.code !== code);
}

export function BulkDialog({ system, firstAreaId, onClose }: { system: System; firstAreaId: string; onClose: (ran: boolean) => void }) {
  const { api, toast, guard, fail } = useLifeRun();
  const idem = useIdempotency();
  const alive = useAlive();
  // 제출 뒤 첫 영역의 소속이 바뀌면 새 목록에서 대상이 빠질 수 있다. 닫을 때까지 제출 당시 표시를 유지한다.
  const [sent, setSent] = useState<{
    target: AreaMovePreview['targets'][number];
    plan: AreaBulkPlan;
    offOrig: boolean;
    owners: boolean;
    unsettled: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const unsettled = sent?.unsettled;
  const locked = busy || !!sent;
  // 대상 후보는 옮기기 미리보기의 targets(가장 최근 등록 먼저 — 시스템 목록 계약에는 등록 순이 없다)
  const tq = useQuery({
    queryKey: [...areasKey(system.code), 'bulk-targets', firstAreaId],
    enabled: !sent,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('areasMovePreview', { path: { areaId: firstAreaId }, query: {}, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.targets;
    },
  });
  const [target, setTarget] = useState<string | null>(null);
  const list = sent ? [sent.target] : targetsInOrder(tq.data ?? []);
  const t = sent?.target.code ?? target ?? tq.data?.[0]?.code ?? null;
  const pq = useQuery({
    queryKey: [...areasKey(system.code), 'bulk-plan', t ?? ''],
    enabled: !!t && !locked,
    retry: false,
    staleTime: 0,
    queryFn: async ({ signal }): Promise<AreaBulkPlan> => {
      const r = await api.call('areasBulkPlan', { path: { code: system.code }, query: { target: t! }, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data;
    },
  });
  const [armed, setArmed] = useState(false);
  const [offOrig, setOffOrig] = useState(true);
  const [owners, setOwners] = useState(true);
  const [res, setRes] = useState<AreaBulkResult | null>(null);
  const resTo = sent?.target;
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (res) headRef.current?.focus();
  }, [res]);
  useEffect(() => {
    if (!sent && tq.isError) {
      toast(LIFE_FAIL.bulk, 'danger');
      onClose(false);
    }
  }, [sent, tq.isError, toast, onClose]);
  if (!sent && !tq.data) return null;
  const plan = sent?.plan ?? (pq.data && pq.data.target === t ? pq.data : null);
  const selected = sent?.target ?? list.find((x) => x.code === t);
  const runnable = !!selected && !!plan && plan.rows.some((r) => r.action !== 'skip');
  const warn = plan && selected ? bulkWarn(plan.rows, selected.name) : null;
  const go = async () => {
    if (locked || !plan || !runnable || !selected) return;
    const submission = { target: selected, plan, owners, offOrig, unsettled: '' };
    if (armed) setSent(submission);
    setBusy(true);
    const ok = await guard(true);
    if (!alive.current) return;
    if (!ok) {
      setSent(null);
      setBusy(false);
      return;
    }
    if (!armed) {
      setBusy(false);
      setArmed(true);
      return;
    }
    const r = await api.call('areasBulkRun', {
      path: { code: system.code },
      body: { target: selected.code, planHash: plan.planHash, owners: owners && plan.owners.length > 0, offOriginals: offOrig },
      headers: { 'Idempotency-Key': idem.key(JSON.stringify([system.code, selected.code, plan.planHash, owners, offOrig])) },
    });
    if (!r.ok) idem.settle(r);
    if (!alive.current) return;
    setBusy(false);
    if (r.ok) {
      setRes(r.data);
      return;
    }
    const f = fail(r, 'bulk');
    if (!f || f.kind !== 'unsettled') setSent(null);
    if (!f) return;
    if (f.kind === 'unsettled') {
      // (TP6402-04) 결과 불명 — 일부가 처리됐을 수 있다: 확인 단계를 풀지 않고 계획도 다시 읽지 않으며 실행을 잠근다(닫으면 목록을 다시 읽음)
      toast(f.text, 'info');
      setSent({ ...submission, unsettled: f.text });
      return;
    }
    if (f.kind !== 'session' && f.kind !== 'actor') toast(f.text, 'danger');
    // 계획이 바뀌었으면 다시 계산하고 확인 단계를 푼다
    setArmed(false);
    void pq.refetch();
  };
  return (
    <FormDialog
      id="mo-bulk"
      title="사용 중인 업무 영역 모두 다른 시스템으로"
      focusId="bk-sys"
      backTo="#bulk-btn"
      xwide
      onClose={() => onClose(!!res || !!unsettled)}
      foot={
        <>
          <button type="button" className="btn" id="bk-cancel" onClick={() => onClose(!!res || !!unsettled)}>
            {res || unsettled ? '닫기' : '취소'}
          </button>
          {!res && (
            <button type="button" className="btn primary" id="bk-go" disabled={locked || !runnable} onClick={() => void go()}>
              {armed && warn ? `${warn.n}개 처리 확인` : '모두 처리'}
            </button>
          )}
        </>
      }
    >
      {!res && unsettled && (
        <div className="banner warning u-mb-8" role="alert">
          <Icon name="warn" />
          <div>{unsettled}</div>
        </div>
      )}
      {!res && (
        <div id="bk-plan">
          <div className="caption muted u-mb-8">DBMS를 잘못 넣은 시스템을 바로잡을 때 씁니다. 다른 영역이 참조하는 영역부터 차례로 처리하고, 서로 참조하는 영역은 끝난 뒤 새 영역끼리 다시 잇습니다. 사용 중지한 영역은 대상이 아닙니다.</div>
          <div className="field">
            <label htmlFor="bk-sys">대상 시스템</label>
            <select
              className="input"
              id="bk-sys"
              value={t ?? ''}
              disabled={locked}
              onChange={(e) => {
                if (locked) return;
                setTarget(e.target.value);
                setArmed(false);
              }}
            >
              {list.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} · {s.dbms}
                </option>
              ))}
            </select>
          </div>
          <table className="tbl u-mt-8" aria-busy={(!sent && pq.isFetching) || undefined}>
            <thead>
              <tr>
                <th>순서</th>
                <th>업무 영역</th>
                <th>처리</th>
                <th>타입 변환</th>
                <th>참조</th>
              </tr>
            </thead>
            <tbody id="bk-rows">
              {plan?.rows.map((r) => {
                const a = bulkActionText(r);
                return (
                  <tr key={r.areaId}>
                    <td className="mono">{r.order}</td>
                    <td>
                      <b>{r.name}</b>
                    </td>
                    <td>
                      {a.danger ? (
                        <span className="u-danger">{a.text}</span>
                      ) : (
                        <>
                          {a.text}
                          {a.sub && <span className="caption muted"> {a.sub}</span>}
                        </>
                      )}
                    </td>
                    <td className="mono">{r.typeChanges || '—'}</td>
                    <td className="caption">{bulkRefText(r.refsKeep, r.refsLost)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <label className="flex u-mt-8">
            <input type="checkbox" id="bk-off" checked={sent?.offOrig ?? offOrig} disabled={locked} onChange={(e) => !locked && setOffOrig(e.target.checked)} /> 복제한 원본 영역은 사용 중지합니다(사유: 대상 시스템으로 복제함)
          </label>
          {plan && plan.owners.length > 0 && (
            <div id="bk-own" className="u-mt-8">
              <label className="flex">
                <input type="checkbox" id="bk-own-on" checked={sent?.owners ?? owners} disabled={locked} onChange={(e) => !locked && setOwners(e.target.checked)} /> {bulkOwnersText(plan.owners.map((o) => o.name))}
              </label>
              <div className="caption muted">끄면 이분들은 새 시스템의 모델을 편집 · 결재할 수 없습니다. 나중에 설정 › 사용자 · 역할에서 바꿀 수 있습니다.</div>
            </div>
          )}
          <div id="bk-warn" className="u-mt-8" role="status">
            {armed && warn && <b className="u-danger">{warn.text}</b>}
          </div>
        </div>
      )}
      {res && resTo && (
        <div id="bk-done" className="u-mt-8" role="status">
          <h4 id="bk-res-t" tabIndex={-1} className="u-mt-0" ref={headRef}>
            {bulkHead(res)}
          </h4>
          <ul style={{ margin: 0, paddingLeft: 16, lineHeight: '22px' }}>
            {res.rows.map((x) => (
              <li key={`${x.areaId}-${x.result}`} className={x.result === 'fail' ? 'u-danger' : x.result === 'skip' ? 'muted' : undefined}>
                {x.text}
                {x.openId && (
                  <>
                    {' '}
                    <Link to={`/model?area=${encodeURIComponent(x.openId)}`}>
                      열기
                      <Icon name="ext" size={12} />
                    </Link>
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className={`banner ${res.left ? 'warning' : 'info'} u-mt-8`}>
            <Icon name={res.left ? 'warn' : 'check'} />
            <div>
              {res.left ? (
                bulkLeftText(system.name, res.left)
              ) : (
                <>
                  <b>{system.name}</b>에 남은 업무 영역이 없습니다. <Link to="/settings#sys">설정 › 시스템 › [시스템 정보]에서 이 시스템 사용 중지</Link>
                </>
              )}
              <br />
              <Link to={`/system?system=${encodeURIComponent(resTo.code)}`}>{resTo.name} 시스템 홈</Link>
              {!res.left && <div className="caption u-mt-4">{bulkRenameText(system.name, resTo.name)}</div>}
            </div>
          </div>
        </div>
      )}
    </FormDialog>
  );
}
