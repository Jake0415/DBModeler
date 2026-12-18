/**
 * 로그인(SC-56) — 목업 login.html. 셸 없이(app.js 3510줄 bare), 세션 없이 그린다.
 * - 제출: 빈 칸 검사(79줄) → authLogin → 실패 문구는 #lg-err(role=alert) + 해당 칸 aria-invalid · aria-describedby · 포커스(64줄).
 *   실패 해석은 session/authError(로그인 401은 계정 상태 판단을 서버에 맡김 — 81줄).
 * - 임시 비밀번호(pwChangeRequired): 같은 화면에서 로그인 폼을 숨기고 변경 폼(36 ~ 43줄). 순서는 99 ~ 106줄 — 규칙 → 이전과 같음 → 확인 불일치 → authChangePassword.
 *   current(로그인한 비밀번호)는 이 컴포넌트의 ref(TransientSecret)에만 — 변경 성공 · 로그인 폼 복귀 · 화면 떠남에서 지운다.
 * - 캐시: 로그인 화면에 들어오면 · 로그인에 성공하면(변경 단계로 가는 갈래 포함) 이전 세션의 나(me) · 데이터 캐시를 비운다 — 뒤로 가기 · 보호 주소로
 *   SessionGate에 가도 캐시만으로 이전 계정의 셸을 그리지 않고 서버에 다시 묻는다(리뷰 TP108-01 · R-05 · F-159).
 * - 이동: 성공하면 검사한 from 또는 시작 화면(63줄 safe || start — 마이페이지 › 환경 ‘시작 화면’, T-P4-204 · loginRules startPath).
 * - 화면을 떠나면(unmount) 보내던 요청을 끊고, 그 뒤 도착한 응답은 보관값 · 화면 상태 · 이동을 건드리지 않는다(리뷰 TP108-03).
 *   서버 세션이 바뀌었을 수 있으니 나 캐시만 무효로 해 지금 화면이 서버에 다시 묻게 한다.
 * - 배너: revoked(61줄) > fail(58줄 SSO 실패) > expired(59줄, 돌아갈 화면 이름은 글자로만).
 * - SSO · 비상 로그인 · 비밀번호 기한(T-P4-304, 65 ~ 72 · 79 · 91 · 95 ~ 96줄): 인증 방식(authGetOptions)에 따라 ‘또는’ + [사내 SSO로 로그인] ·
 *   SSO만 화면(폼 숨김 · [SSO 장애 · 관리자 비상 로그인] → 사유 칸 + 폼 → authBreakGlass). 판정 · 문구는 login/loginRules, 호출은 login/authSsoApi.
 *   돌아오기 실패 ?fail=1|stopped|expired&err=오류 ID — 오류 ID는 모양이 맞을 때만 글자로. 기한 지남(pwChangeReason expired)은 변경 폼 문구만 다르다.
 * - 판 정보 꼬리(109줄) · 로고 옆 기관명: 빌드 때 값(lib/buildInfo — D-027, T-P1-26).
 * - 변경 성공: 106줄 flash ‘비밀번호를 바꿨습니다’(success) — 이동 상태(shell/Toast flashState)에 실어 다음 화면의 셸 토스트로 띄운다(BH-login-035 · F-163).
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { useApi } from '../context';
import { Icon, Mark } from '../shell/icons';
import { flashState } from '../shell/Toast';
import { clearTree } from '../shell/treeCmdBus';
import { startSession } from '../shell/idleRules';
import { ME_QUERY_KEY } from '../session/SessionGate';
import { endSession } from '../session/sessionIdentity';
import { STATE_CHANGED, changeFailure, loginFailure } from '../session/authError';
import { AUTH_DEFAULTS, pwProblems, pwRuleText } from '../session/pwRules';
import { returnName, safeReturnTo } from '../session/returnTo';
import { TransientSecret } from '../session/transientSecret';
import { ACTOR_SAME_TEXT, actorChangedText, actorRefused, recheckActor, setLoginActor } from '../session/actor';
import { useDocTitle } from './useDocTitle';
import { ORG_NAME, versionLine } from '../lib/buildInfo';
import { SSO_FAIL_BANNER, type AuthOptions } from '@neodb/domain';
import { authSsoApi } from './login/authSsoApi';
import { draftStore, dropForeignAreaDrafts } from './system/areaDraft';
import {
  BREAK_BUTTON, BREAK_WHY_EMPTY, BREAK_WHY_LABEL, BREAK_WHY_PH, SSO_BUTTON, SSO_ONLY_HELP, SSO_START_FAILED, TEMP_WHY,
  authOptionsOf, breakGlassFailure, changeReasonOf, changeWhyText, idpNav, idpRequestOf, loginModeView, ssoReturnOf, ssoReturnTo, ssoStartFailure, startPath, submitToIdp,
} from './login/loginRules';
import { readStart } from '../shell/prefs';
import { readTree } from '../shell/treeStore';

type LoginField = 'why' | 'id' | 'pw';
type ChangeField = 'n1' | 'n2';
type Shown<F> = { text: string; field?: F } | null;

function Banner({ kind, children }: { kind: 'info' | 'danger'; children: ReactNode }) {
  return (
    <div className={`banner ${kind} u-mb-12`}>
      <i data-ic={kind === 'info' ? 'info' : 'warn'}>
        <Icon name={kind === 'info' ? 'info' : 'warn'} size={14} />
      </i>
      <div>{children}</div>
    </div>
  );
}

export function LoginPage() {
  const api = useApi();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const back = safeReturnTo(sp.get('from'));
  const [stage, setStage] = useState<'login' | 'change'>('login');
  const [who, setWho] = useState('');
  // SSO 돌아오기 실패 — 중지 · 기한 지남은 #lg-err 문구로(목업 70줄), 나머지는 배너
  const ssoBack = ssoReturnOf(sp.get('fail'), sp.get('err'));
  const [err, setErr] = useState<Shown<LoginField>>(ssoBack?.kind === 'error' ? { text: ssoBack.text } : null);
  const [opts, setOpts] = useState<AuthOptions | null>(null);
  const [breakGlass, setBreakGlass] = useState(false);
  const [changeWhy, setChangeWhy] = useState(TEMP_WHY);
  const view = loginModeView(opts, breakGlass);
  const [cerr, setCerr] = useState<Shown<ChangeField>>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const secretRef = useRef<TransientSecret | null>(null);
  secretRef.current ??= new TransientSecret();
  const secret = secretRef.current;
  const refs = {
    why: useRef<HTMLInputElement>(null),
    id: useRef<HTMLInputElement>(null),
    pw: useRef<HTMLInputElement>(null),
    n1: useRef<HTMLInputElement>(null),
    n2: useRef<HTMLInputElement>(null),
  } satisfies Record<LoginField | ChangeField, RefObject<HTMLInputElement | null>>;
  /** 다음 그리기 뒤 포커스할 칸 — 숨어 있던 폼이 보인 뒤에 옮긴다 */
  const focusNext = useRef<LoginField | ChangeField | null>('id');
  /** 화면이 살아 있는가 · 보내는 중인 요청 — 떠난 뒤 도착한 응답을 버리려고(TP108-03) */
  const alive = useRef(false);
  const inflight = useRef<AbortController | null>(null);

  useEffect(() => {
    // 칸이 그려진 뒤에만 소비한다 — 앞 그리기의 미뤄진 effect가 사유 칸(비상 로그인)이 생기기 전에 요청을 써 버리지 않게
    const f = focusNext.current;
    const el = f ? refs[f].current : null;
    if (el) {
      focusNext.current = null;
      el.focus();
    }
  });
  useDocTitle('로그인 · NeoDB');
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      inflight.current?.abort();
      inflight.current = null;
      secret.clear();
      setLoginActor(null); // 화면을 떠나면 로그인 화면이 아는 계정도 버린다(F-721)
    };
  }, [secret]);
  // 로그인 화면에 왔다 = 지금 캐시의 세션을 더는 믿지 않는다(만료 · 회수 · 로그아웃 · 변경 전용 세션 뒤) — TP108-01
  // 캐시 밖 계정별 보관물 · 늦은 응답도 함께 버린다(epoch 올림, TP6403-01)
  useEffect(() => endSession(qc), [qc]);
  // 인증 방식(로그인 전 공개 값) — 받지 못하면 ID · 비밀번호 화면 그대로
  useEffect(() => {
    const ac = new AbortController();
    authSsoApi
      .options(api, ac.signal)
      .then((r) => {
        if (!ac.signal.aborted && r.ok) setOpts(authOptionsOf(r.data));
      })
      .catch(() => {});
    return () => ac.abort();
  }, [api]);

  const begin = () => {
    busyRef.current = true;
    setBusy(true);
  };
  const end = () => {
    busyRef.current = false;
    setBusy(false);
  };
  const showErr = (e: NonNullable<Shown<LoginField>>) => {
    setErr(e);
    if (e.field) focusNext.current = e.field;
  };
  const showCerr = (e: NonNullable<Shown<ChangeField>>) => {
    setCerr(e);
    if (e.field) focusNext.current = e.field;
  };
  const clear = (...fs: Array<LoginField | ChangeField>) => {
    for (const f of fs) if (refs[f].current) refs[f].current.value = '';
  };
  /** 보내고 응답(실패면 undefined)을 기다린다 — 기다리는 사이 화면을 떠났으면 left(응답은 쓰지 않는다) */
  const send = async <T,>(run: (signal: AbortSignal) => Promise<T>): Promise<{ left: true } | { left: false; r: T | undefined }> => {
    const ac = new AbortController();
    inflight.current = ac;
    begin();
    let r: T | undefined;
    try {
      r = await run(ac.signal);
    } catch {
      r = undefined; // 결과를 모른다 — 실패로 안내
    }
    if (!alive.current) {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      return { left: true };
    }
    inflight.current = null;
    end();
    return { left: false, r };
  };
  // 안전한 from이 없으면 시작 화면(마이페이지 › 환경 — 목업 login.html 63줄 go()). 최근 업무 영역 = 그 사람이 마지막에 연 영역(모델 트리 저장 값)
  // 복귀 화면을 열기 전에 다른 계정이 보관한 영역 창 입력을 지운다 — 복귀 화면이 SessionGate 밖(ERD 인쇄)이어도(F-1203 · TP6G7D-RR1-01)
  const go = (uid: string, state?: object) => {
    const s = draftStore();
    if (s) dropForeignAreaDrafts(s, uid, Date.now());
    goTo(uid, state);
  };
  const goTo = (uid: string, state?: object) => void nav(back ?? startPath(readStart(), readTree(uid).area), { replace: true, state });

  const onLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    setErr(null);
    const why = (refs.why.current?.value ?? '').trim();
    const id = (refs.id.current?.value ?? '').trim().toLowerCase();
    const pw = refs.pw.current?.value ?? '';
    // 비상 로그인은 사유를 먼저 본다(목업 79줄)
    if (breakGlass && !why) return showErr({ text: BREAK_WHY_EMPTY, field: 'why' });
    if (!id) {
      // F-182: 화면 검사 실패도 서버 실패 때와 같게 비밀번호 칸을 비운다
      clear('pw');
      return showErr({ text: 'ID를 입력하세요', field: 'id' });
    }
    if (!pw) return showErr({ text: '비밀번호를 입력하세요', field: 'pw' });
    const out = await send((signal) =>
      breakGlass ? authSsoApi.breakGlass(api, { id, password: pw, why }, signal) : api.call('authLogin', { body: { id, password: pw }, signal }),
    );
    // D-008 TP108-06: 돌아온 뒤 호출부에서도 살아 있음을 다시 본다
    if (out.left || !alive.current) return;
    const r = out.r;
    clear('pw');
    if (r?.ok) {
      // 서버 세션이 이 계정으로 바뀌었다 — 갈래(변경 단계 · 이동)보다 먼저 이전 세션의 캐시를 비운다(TP108-01)
      endSession(qc); // 로그인 화면에 온 뒤 앞 세션이 보낸 요청의 늦은 응답도 버린다(TP6403-01)
      clearTree(); // 이전 세션의 모델 트리 자료 · 이어받을 명령도(TP2406g-R1-01)
      // 새 세션 표지 · 지난 세션의 공유 유휴 시각 비우기(TP4004-R1 · R2 — 다른 탭의 지난 세션이 이 세션을 로그아웃하지 않게)
      startSession(window.localStorage);
      if (r.data.pwChangeRequired) {
        secret.set(pw);
        // 변경 단계의 비밀번호 변경(쓰기)에 붙일 계정 — /auth/me 전이라 로그인한 ID(= 사용자 id)를 화면이 안다(F-721 · session/actor)
        setLoginActor(id);
        setWho(id);
        setCerr(null);
        setChangeWhy(changeWhyText(changeReasonOf(r.data)));
        setStage('change');
        focusNext.current = 'n1';
        return;
      }
      go(id);
      return;
    }
    showErr(breakGlass ? breakGlassFailure(r) : loginFailure(r));
  };

  /** [사내 SSO로 로그인] — 시작 요청(돌아갈 화면) → IdP로(GET 이동 · POST 폼 제출). 로컬 잠금은 서버가 그대로 둔다 */
  const onSso = async () => {
    if (busyRef.current) return;
    setErr(null);
    // 돌아갈 화면 = from 또는 시작 화면 설정(TP4204-01 — 비밀번호 로그인의 go()와 같은 판정)
    const out = await send((signal) => authSsoApi.start(api, ssoReturnTo(back, readStart()), signal));
    if (out.left || !alive.current) return;
    const r = out.r;
    if (!r?.ok) return showErr({ text: ssoStartFailure(r) });
    const to = idpRequestOf(r.data);
    if (!to) return showErr({ text: SSO_START_FAILED });
    if (to.method === 'GET') idpNav.assign(to.url);
    else submitToIdp(document, { ...to, method: 'POST' });
  };

  /** [SSO 장애 · 관리자 비상 로그인] — 버튼이 숨고 사유 칸 + ID · 비밀번호 폼(목업 72줄) */
  const onBreak = () => {
    setErr(null);
    setBreakGlass(true);
    focusNext.current = 'why';
  };

  const backToLogin = (text: string) => {
    secret.clear();
    setLoginActor(null);
    clear('n1', 'n2');
    setCerr(null);
    setStage('login');
    setErr({ text });
  };

  /**
   * 변경 요청이 행위자 거절(409 SESSION_ACTOR_MISMATCH)을 받음 — /auth/me로 지금 세션의 계정을 다시 확인한다(D-077 뼈대 3 · D-056).
   * - 다른 계정: 보관한 지금 비밀번호 · 로그인 계정(setLoginActor)을 버리고, 이전 세션 캐시를 비운 뒤 새 세션의 첫 화면으로 · 바뀐 계정 안내
   * - 같은 계정(헤더 빠짐 등): 변경 단계에 남아 오류 안내 — 보낸 요청은 다시 보내지 않는다
   * - 확인 실패(세션 없음 · 통신): 로그인 단계로(상태가 바뀜 안내)
   */
  const onActorRefused = async () => {
    // 셸(ActorMismatchWatch)과 같은 다시 확인 · 계정 전환 경로 — 앞 계정은 로그인한 ID(나 캐시는 비어 있다). 바뀌면 epoch가 올라
    // 앱 시작 때 설치된 복원 포트 등이 앞 계정의 멱등 키 · 간직본을 버린다(TP3003-R1-01)
    const out = await send((signal) => recheckActor(api, qc, { prevId: who, signal }));
    if (out.left || !alive.current) return;
    const m = out.r;
    if (m?.kind === 'changed') {
      secret.clear();
      setLoginActor(null);
      clearTree();
      // 새 세션의 첫 화면으로 — 돌아갈 주소(from)는 앞 계정의 것이라 쓰지 않는다
      void nav('/', { replace: true, state: flashState(actorChangedText(m.me), 'danger') });
      return;
    }
    if (m?.kind === 'same') return showCerr({ text: ACTOR_SAME_TEXT, field: 'n1' });
    backToLogin(STATE_CHANGED);
  };

  const onChange = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    const current = secret.get();
    if (current === null) return backToLogin(STATE_CHANGED);
    setCerr(null);
    const n1 = refs.n1.current?.value ?? '';
    const n2 = refs.n2.current?.value ?? '';
    const p = pwProblems(who, n1);
    const bad: NonNullable<Shown<ChangeField>> | null = p.length
      ? { text: `비밀번호 규칙: ${p.join(' · ')}`, field: 'n1' }
      : n1 === current
        ? { text: '이전 비밀번호와 같습니다', field: 'n1' }
        : n1 !== n2
          ? { text: '비밀번호가 서로 다릅니다', field: 'n2' }
          : null;
    if (bad) {
      // F-182: 화면 검사 실패도 서버 실패 때와 같게 새 비밀번호 칸을 비운다
      clear('n1', 'n2');
      return showCerr(bad);
    }
    const out = await send((signal) => api.call('authChangePassword', { body: { current, next: n1 }, signal }));
    // D-008 TP108-06: 돌아온 뒤 호출부에서도 살아 있음을 다시 본다
    if (out.left || !alive.current) return;
    const r = out.r;
    clear('n1', 'n2');
    if (r?.ok) {
      secret.clear();
      qc.clear();
      go(who, flashState('비밀번호를 바꿨습니다', 'success'));
      return;
    }
    // 행위자 거절 — 업무 실패로 해석하기 전에 거른다. 로그인 화면은 셸 밖이라 거절 감시(ActorMismatchWatch)가 없어 여기서 다시 확인한다(TP3003-01)
    if (actorRefused(r)) return onActorRefused();
    const o = changeFailure(r);
    if (o.stage === 'login') return backToLogin(o.text);
    showCerr({ text: o.text, field: o.field });
  };

  const revoked = sp.get('revoked'), ssoFail = sp.get('fail'), expired = sp.get('expired');
  const banner = revoked ? (
    <Banner kind="info">계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.</Banner>
  ) : ssoFail && ssoBack?.kind === 'banner' ? (
    <Banner kind="danger">
      {SSO_FAIL_BANNER}
      {ssoBack.errorId && (
        <>
          {' '}
          <span className="mono caption">오류 ID {ssoBack.errorId}</span>
        </>
      )}
    </Banner>
  ) : expired ? (
    <Banner kind="info">
      세션이 만료됐습니다. 편집 중이던 내용은 이 브라우저에 보관돼 있고, 로그인하면 <b>{returnName(back)}</b> 화면으로 돌아가 이어서 작업합니다.
    </Banner>
  ) : null;

  const formShown = stage === 'login' && view.form;
  const inv = (f: LoginField) => (err?.field === f ? { 'aria-invalid': true as const, 'aria-describedby': 'lg-err' } : {});
  const cinv = (f: ChangeField) => (cerr?.field === f ? { 'aria-describedby': 'lg-cerr' } : {});

  return (
    <div id="app" className="bare">
      <div id="content" className="page">
        <div className="scroll">
          <main className="lg" aria-labelledby="lg-t">
            <div className="brand u-fs-16">
              <Mark size={24} />
              <span className="wm">NeoDB</span> <span className="caption muted">{ORG_NAME}</span>
            </div>
            <h1 id="lg-t">로그인</h1>
            <div className="sub" id="lg-sub">
              {view.sub}
            </div>
            <div id="lg-banner">{banner}</div>
            <form id="lg-form" noValidate hidden={!formShown} onSubmit={(e) => void onLogin(e)}>
              {view.why && (
                <div className="field">
                  <label htmlFor="lg-why">{BREAK_WHY_LABEL}</label>
                  <input className="input" id="lg-why" ref={refs.why} placeholder={BREAK_WHY_PH} maxLength={200} {...inv('why')} />
                </div>
              )}
              <div className="field">
                <label htmlFor="lg-id">ID</label>
                <input className="input mono" id="lg-id" ref={refs.id} autoComplete="username" autoCapitalize="off" spellCheck={false} {...inv('id')} />
              </div>
              <div className="field">
                <label htmlFor="lg-pw">비밀번호</label>
                <input className="input mono" id="lg-pw" ref={refs.pw} type="password" autoComplete="current-password" {...inv('pw')} />
              </div>
              <div className="lg-err" id="lg-err" role="alert">
                {formShown ? err?.text : ''}
              </div>
              <button className="btn primary u-mt-8" id="lg-go" type="submit" aria-busy={(busy && stage === 'login') || undefined}>
                로그인
              </button>
            </form>
            <form id="lg-change" noValidate hidden={stage !== 'change'} onSubmit={(e) => void onChange(e)}>
              <div className="banner warning u-mb-12">
                <i data-ic="warn">
                  <Icon name="warn" size={14} />
                </i>
                <div id="lg-change-why">{changeWhy}</div>
              </div>
              <div className="field">
                <label htmlFor="lg-n1">새 비밀번호</label>
                <input className="input mono" id="lg-n1" ref={refs.n1} type="password" autoComplete="new-password" {...cinv('n1')} />
              </div>
              <div className="field">
                <label htmlFor="lg-n2">새 비밀번호 확인</label>
                <input className="input mono" id="lg-n2" ref={refs.n2} type="password" autoComplete="new-password" {...cinv('n2')} />
              </div>
              <div className="caption muted" id="lg-rule">
                {stage === 'change' ? pwRuleText() : ''}
              </div>
              <div className="lg-err" id="lg-cerr" role="alert">
                {cerr?.text}
              </div>
              <button className="btn primary u-mt-8" type="submit" aria-busy={(busy && stage === 'change') || undefined}>
                비밀번호 바꾸고 계속
              </button>
            </form>
            <div id="lg-sso" hidden={stage !== 'login'}>
              {/* TP4304-01: SSO만(폼 숨김)이면 복귀 문구 · 시작 오류를 숨은 폼 안이 아니라 SSO 버튼 위에 보인다 */}
              {stage === 'login' && !formShown && (
                <div className="lg-err" id="lg-sso-err" role="alert">
                  {err?.text}
                </div>
              )}
              {view.sep && <div className="lg-sep">또는</div>}
              {view.sso && (
                <button className={view.sso.primary ? 'btn primary' : 'btn'} id="lg-sso-go" type="button" aria-busy={(busy && stage === 'login') || undefined} onClick={() => void onSso()}>
                  {SSO_BUTTON} <span className="caption muted" style={{ marginLeft: 6 }}>{view.sso.label}</span>
                </button>
              )}
              {view.breakBtn && (
                <button className="btn ghost sm" id="lg-break" type="button" style={{ marginTop: 12, height: 28, fontSize: 13 }} onClick={onBreak}>
                  {BREAK_BUTTON}
                </button>
              )}
            </div>
            <div className="caption muted u-mt-16" id="lg-help">
              {view.ssoHelp
                ? SSO_ONLY_HELP
                : `비밀번호를 ${AUTH_DEFAULTS.lockFails}번 틀리면 ${AUTH_DEFAULTS.lockMin}분 동안 잠깁니다. 비밀번호를 잊었으면 관리자에게 초기화를 요청하세요(내선 1234).`}
            </div>
            <div className="foot" id="lg-foot">
              {versionLine()}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
