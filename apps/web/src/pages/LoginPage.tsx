/**
 * 로그인(SC-56) — 목업 login.html. 셸 없이(app.js 3510줄 bare), 세션 없이 그린다.
 * - 제출: 빈 칸 검사(79줄) → authLogin → 실패 문구는 #lg-err(role=alert) + 해당 칸 aria-invalid · aria-describedby · 포커스(64줄).
 *   실패 해석은 session/authError(로그인 401은 계정 상태 판단을 서버에 맡김 — 81줄).
 * - 임시 비밀번호(pwChangeRequired): 같은 화면에서 로그인 폼을 숨기고 변경 폼(36 ~ 43줄). 순서는 99 ~ 106줄 — 규칙 → 이전과 같음 → 확인 불일치 → authChangePassword.
 *   current(로그인한 비밀번호)는 이 컴포넌트의 ref(TransientSecret)에만 — 변경 성공 · 로그인 폼 복귀 · 화면 떠남에서 지운다.
 * - 이동: 성공하면 나(me) 캐시를 비우고(이전 사용자가 남지 않게 — F-159) 검사한 from 또는 /(63줄 safe || start — 시작 화면 설정은 마이페이지 작업 몫).
 * - 배너: revoked(61줄) > fail(58줄 SSO 실패) > expired(59줄, 돌아갈 화면 이름은 글자로만).
 * 만들지 않음(계약에 없음): SSO 버튼 · 비상 로그인(65 ~ 72줄), 90일 변경 주기(95줄), 판 정보 꼬리(109줄), 변경 성공 토스트(106줄 flash — F-163).
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { useApi } from '../context';
import { Icon, Mark } from '../shell/icons';
import { STATE_CHANGED, changeFailure, loginFailure } from '../session/authError';
import { AUTH_DEFAULTS, pwProblems, pwRuleText } from '../session/pwRules';
import { returnName, safeReturnTo } from '../session/returnTo';
import { TransientSecret } from '../session/transientSecret';
import { useDocTitle } from './useDocTitle';

type LoginField = 'id' | 'pw';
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
  const [err, setErr] = useState<Shown<LoginField>>(null);
  const [cerr, setCerr] = useState<Shown<ChangeField>>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const secretRef = useRef<TransientSecret | null>(null);
  secretRef.current ??= new TransientSecret();
  const secret = secretRef.current;
  const refs = {
    id: useRef<HTMLInputElement>(null),
    pw: useRef<HTMLInputElement>(null),
    n1: useRef<HTMLInputElement>(null),
    n2: useRef<HTMLInputElement>(null),
  } satisfies Record<LoginField | ChangeField, RefObject<HTMLInputElement | null>>;
  /** 다음 그리기 뒤 포커스할 칸 — 숨어 있던 폼이 보인 뒤에 옮긴다 */
  const focusNext = useRef<LoginField | ChangeField | null>('id');

  useEffect(() => {
    const f = focusNext.current;
    if (f) {
      focusNext.current = null;
      refs[f].current?.focus();
    }
  });
  useDocTitle('로그인 · NeoDB');
  useEffect(() => () => secret.clear(), [secret]);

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
  const done = () => {
    qc.clear();
    void nav(back ?? '/', { replace: true });
  };

  const onLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    setErr(null);
    const id = (refs.id.current?.value ?? '').trim().toLowerCase();
    const pw = refs.pw.current?.value ?? '';
    if (!id) return showErr({ text: 'ID를 입력하세요', field: 'id' });
    if (!pw) return showErr({ text: '비밀번호를 입력하세요', field: 'pw' });
    begin();
    let r: Awaited<ReturnType<typeof api.call<'authLogin'>>> | undefined;
    try {
      r = await api.call('authLogin', { body: { id, password: pw } });
    } catch {
      r = undefined; // 결과를 모른다 — 실패로 안내
    } finally {
      end();
    }
    clear('pw');
    if (r?.ok) {
      if (r.data.pwChangeRequired) {
        secret.set(pw);
        setWho(id);
        setCerr(null);
        setStage('change');
        focusNext.current = 'n1';
        return;
      }
      done();
      return;
    }
    showErr(loginFailure(r));
  };

  const backToLogin = (text: string) => {
    secret.clear();
    clear('n1', 'n2');
    setCerr(null);
    setStage('login');
    setErr({ text });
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
    if (p.length) return showCerr({ text: `비밀번호 규칙: ${p.join(' · ')}`, field: 'n1' });
    if (n1 === current) return showCerr({ text: '이전 비밀번호와 같습니다', field: 'n1' });
    if (n1 !== n2) return showCerr({ text: '비밀번호가 서로 다릅니다', field: 'n2' });
    begin();
    let r: Awaited<ReturnType<typeof api.call<'authChangePassword'>>> | undefined;
    try {
      r = await api.call('authChangePassword', { body: { current, next: n1 } });
    } catch {
      r = undefined;
    } finally {
      end();
    }
    clear('n1', 'n2');
    if (r?.ok) {
      secret.clear();
      done();
      return;
    }
    const o = changeFailure(r);
    if (o.stage === 'login') return backToLogin(o.text);
    showCerr({ text: o.text, field: o.field });
  };

  const revoked = sp.get('revoked'), ssoFail = sp.get('fail'), expired = sp.get('expired');
  const banner = revoked ? (
    <Banner kind="info">계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.</Banner>
  ) : ssoFail ? (
    <Banner kind="danger">SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.</Banner>
  ) : expired ? (
    <Banner kind="info">
      세션이 만료됐습니다. 편집 중이던 내용은 이 브라우저에 보관돼 있고, 로그인하면 <b>{returnName(back)}</b> 화면으로 돌아가 이어서 작업합니다.
    </Banner>
  ) : null;

  const inv = (f: LoginField) => (err?.field === f ? { 'aria-invalid': true as const, 'aria-describedby': 'lg-err' } : {});
  const cinv = (f: ChangeField) => (cerr?.field === f ? { 'aria-describedby': 'lg-cerr' } : {});

  return (
    <div id="app" className="bare">
      <div id="content" className="page">
        <div className="scroll">
          <main className="lg" aria-labelledby="lg-t">
            <div className="brand u-fs-16">
              <Mark size={24} />
              <span className="wm">NeoDB</span> <span className="caption muted">한국데이터진흥원</span>
            </div>
            <h1 id="lg-t">로그인</h1>
            <div className="sub" id="lg-sub">
              ID와 비밀번호를 입력하세요.
            </div>
            <div id="lg-banner">{banner}</div>
            <form id="lg-form" noValidate hidden={stage !== 'login'} onSubmit={(e) => void onLogin(e)}>
              <div className="field">
                <label htmlFor="lg-id">ID</label>
                <input className="input mono" id="lg-id" ref={refs.id} autoComplete="username" autoCapitalize="off" spellCheck={false} {...inv('id')} />
              </div>
              <div className="field">
                <label htmlFor="lg-pw">비밀번호</label>
                <input className="input mono" id="lg-pw" ref={refs.pw} type="password" autoComplete="current-password" {...inv('pw')} />
              </div>
              <div className="lg-err" id="lg-err" role="alert">
                {err?.text}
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
                <div id="lg-change-why">임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 계속할 수 있습니다.</div>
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
            <div id="lg-sso" hidden={stage !== 'login'} />
            <div className="caption muted u-mt-16" id="lg-help">
              비밀번호를 {AUTH_DEFAULTS.lockFails}번 틀리면 {AUTH_DEFAULTS.lockMin}분 동안 잠깁니다. 비밀번호를 잊었으면 관리자에게 초기화를 요청하세요(내선 1234).
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
