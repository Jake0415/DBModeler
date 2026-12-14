/**
 * 마이페이지 › 보안(SC-51) — 목업 mypage.html 76 ~ 93 · 133 ~ 146줄.
 * - 인증 방식(BH-mypage-041 · 042): SSO 계정(Me.auth = sso)이면 ‘사내 SSO’ + ‘비밀번호는 기관 통합 인증({프로토콜})에서 바꿉니다’, 비밀번호 변경 행 숨김.
 *   자체 계정이면 ‘ID · 비밀번호’ + ‘이 시스템의 자체 계정입니다’(로그인 방식이 SSO 겸용이면 ‘ · 로그인 화면에서 SSO도 쓸 수 있습니다’ — authGetOptions).
 * - 비밀번호 변경(authChangePassword). 비밀번호 값은 입력 칸(DOM)에만 — 상태 · 캐시 · 저장소 · 주소에 넣지 않는다.
 *   실패하면 세 칸을 비운다(F-182와 같은 규칙). 마지막 변경 = 오늘 − Me.pwAgeDays, 주기 = Me.pwDays.
 * - 접속 중인 세션 · 최근 로그인(BH-mypage-048 ~ 050)은 서버 API가 없어 그리지 않는다(BE 후속).
 */
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@neodb/api-client';
import { useApi, useToday } from '../../context';
import { ME_QUERY_KEY } from '../../session/SessionGate';
import { myPwFailure } from '../../session/authError';
import { myPwRuleText } from '../../session/pwRules';
import { useToast } from '../../shell/Toast';
import { checkPwChange, type PwField } from './pwCheck';
import { pwChangedAt } from './myRules';

function AuthKind({ me }: { me: Me }) {
  const api = useApi();
  const opt = useQuery({
    queryKey: ['auth', 'options'],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('authGetOptions', { signal });
      return r.ok ? r.data : null;
    },
  });
  if (me.auth === 'sso')
    return (
      <div id="sec-auth">
        <span className="badge b-success">사내 SSO</span> <span className="caption muted">비밀번호는 기관 통합 인증({opt.data?.protocolLabel ?? 'SSO'})에서 바꿉니다</span>
      </div>
    );
  return (
    <div id="sec-auth">
      <span className="badge">ID · 비밀번호</span>{' '}
      <span className="caption muted">이 시스템의 자체 계정입니다{opt.data && opt.data.mode !== 'local' ? ' · 로그인 화면에서 SSO도 쓸 수 있습니다' : ''}</span>
    </div>
  );
}

function PwRow({ me, barOn }: { me: Me; barOn: boolean }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const today = useToday();
  const [err, setErr] = useState('');
  const [pwAt, setPwAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const alive = useRef(false);
  const refs = { cur: useRef<HTMLInputElement>(null), n1: useRef<HTMLInputElement>(null), n2: useRef<HTMLInputElement>(null) } satisfies Record<
    PwField,
    RefObject<HTMLInputElement | null>
  >;
  const focusNext = useRef<PwField | null>(null);
  useEffect(() => {
    const f = focusNext.current;
    if (f) {
      focusNext.current = null;
      refs[f].current?.focus();
    }
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const clearAll = () => {
    for (const r of Object.values(refs)) if (r.current) r.current.value = '';
  };
  const show = (text: string, field?: PwField) => {
    clearAll();
    setErr(text);
    if (field) focusNext.current = field;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    const cur = refs.cur.current?.value ?? '';
    const n1 = refs.n1.current?.value ?? '';
    const n2 = refs.n2.current?.value ?? '';
    const bad = checkPwChange(me.id, cur, n1, n2);
    if (bad) return show(bad.text, bad.field);
    busyRef.current = true;
    setBusy(true);
    let r: Awaited<ReturnType<typeof api.call<'authChangePassword'>>> | undefined;
    try {
      r = await api.call('authChangePassword', { body: { current: cur, next: n1 } });
    } catch {
      r = undefined;
    }
    busyRef.current = false;
    if (!alive.current) return;
    setBusy(false);
    if (r?.ok) {
      clearAll();
      setErr('');
      setPwAt(today);
      // 서버가 다른 세션을 끝내고 이 세션에 새 토큰을 줬다 — 나를 다시 읽는다
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      toast('비밀번호를 바꿨습니다 · 다른 기기의 세션은 다시 로그인해야 합니다', 'success');
      return;
    }
    const f = myPwFailure(r);
    if (f.kind === 'actor') return; // 행위자 거절 — 셸이 다시 확인 · 안내(TP3003-02)
    if (f.kind === 'session') {
      clearAll();
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      return;
    }
    show(f.text, f.field);
  };
  const desc = err ? { 'aria-describedby': 's-err' } : {};
  return (
    <div className="set-row" id="sec-pwrow">
      <div className="l">
        <b>비밀번호 변경</b>
      </div>
      <form id="sec-pw" noValidate onSubmit={(e) => void onSubmit(e)}>
        <div className="field">
          <label htmlFor="s-cur">지금 비밀번호</label>
          <input className="input mono" id="s-cur" ref={refs.cur} type="password" autoComplete="current-password" {...desc} />
        </div>
        <div className="field">
          <label htmlFor="s-n1">새 비밀번호</label>
          <input className="input mono" id="s-n1" ref={refs.n1} type="password" autoComplete="new-password" {...desc} />
        </div>
        <div className="field">
          <label htmlFor="s-n2">새 비밀번호 확인</label>
          <input className="input mono" id="s-n2" ref={refs.n2} type="password" autoComplete="new-password" {...desc} />
        </div>
        <div className="caption muted" id="s-rule">
          {myPwRuleText()}
        </div>
        <div className="caption s-err" id="s-err" role="alert">
          {err}
        </div>
        <div className="flex u-gap-8 u-mt-8">
          <button className={`btn${barOn ? "" : " primary"}`} type="submit" data-now aria-busy={busy || undefined}>
            비밀번호 변경
          </button>
          <span className="now-tag">바로 적용</span>
        </div>
      </form>
      <div className="aside">
        <span className="lastchg" id="sec-pwat">
          마지막 변경 {pwAt ?? pwChangedAt(me.pwAgeDays, today)} · {me.pwDays}일마다 바꿉니다
        </span>
        <span>바꾸면 다른 기기의 세션은 다시 로그인해야 합니다.</span>
      </div>
    </div>
  );
}

/** barOn = 아래 저장 막대가 떠 있나 — 그동안 바로 적용 버튼([비밀번호 변경])은 보조 버튼(한 화면에 주 버튼 하나, BH-mypage-055) */
export function SecurityTab({ me, barOn = false }: { me: Me; barOn?: boolean }) {
  return (
    <>
      <h3 className="set-sec first">인증</h3>
      <div className="set-row">
        <div className="l">
          <b>인증 방식</b>
        </div>
        <AuthKind me={me} />
        <div className="aside">
          <span>로그인 방식은 관리자가 정합니다.</span>
        </div>
      </div>
      {me.auth !== 'sso' && <PwRow me={me} barOn={barOn} />}
    </>
  );
}
