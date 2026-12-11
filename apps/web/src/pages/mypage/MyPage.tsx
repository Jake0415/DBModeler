/**
 * 마이페이지(SC-51) — 목업 mypage.html. 세션만 있으면 열린다(권한 id 없음).
 * - 머리(22 ~ 25 · 130줄): 아바타(이름 첫 글자) · 이름 · 역할 배지(Me.roleNames, 없으면 ‘조회만’)
 * - 알림 설정(T-P3-703 · #notify): 종류마다 앱 알림 · 메일(NotifyPrefs) + 아래 저장 바 — 고친 값은 탭을 바꿔도 남는다
 * - 내 신청(T-P3-042 · #mine): 결재함 ‘내 신청’ 요약(MineTab)
 * - 탭(조정자 판정 ②): 프로필 · 보안 + 복구 사본(T-P2-406r — D-051 확인 필요 2, #recovery). 주소 #profile · #security로 바로 열기, 맞는 탭이 없으면 프로필
 * - 프로필(판정 ①): Me에 있는 값만 조회 전용 — 회사 · 부서 · 연락처 · 표시 이름 · 수정 요청 · 역할 변경 요청 · 결재 위임 · 조회 범위는 계약 후속(F-197)
 * - 보안: 인증 방식(목업 기본 local) · 비밀번호 변경(authChangePassword). 비밀번호 값은 입력 칸(DOM)에만 — 상태 · 캐시 · 저장소 · 주소에 넣지 않는다.
 *   실패하면 세 칸을 비운다(F-182와 같은 규칙). 접속 중인 세션 · 최근 로그인은 API가 없어 그리지 않는다.
 * 403 화면에서 온 ?req=&what=은 역할 변경 요청이 없어 무시한다.
 */
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Me } from '@neodb/api-client';
import { ACCT_KIND, ALL_SYSTEMS, ROLE_NAME, type Role } from '@neodb/domain';
import { PERMS } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { ME_QUERY_KEY } from '../../session/SessionGate';
import { myPwFailure } from '../../session/authError';
import { AUTH_DEFAULTS, myPwRuleText } from '../../session/pwRules';
import { TabList, TabPanel, useHashTab, type TabDef } from '../../shell/Tabs';
import { useToast } from '../../shell/Toast';
import { daysLeft } from '../settings/userRules';
import { checkPwChange, type PwField } from './pwCheck';
import { NotifyBar, NotifyTable, useNotifyPrefs } from './NotifyPrefs';
import { MineTab } from './MineTab';
import { RecoveryTab } from './RecoveryTab';
import { recoverStore } from '../model/recover/store';
import { usePageGuide } from '../../shell/PageGuide';

const TABS: readonly TabDef[] = [
  { id: 'profile', label: '프로필' },
  { id: 'mine', label: '내 신청' },
  { id: 'security', label: '보안' },
  { id: 'recovery', label: '복구 사본' },
  { id: 'notify', label: '알림 설정' },
];

/** 권한표 열 — 목업 293줄 COLS */
const COLS: ReadonlyArray<[Role, string]> = [
  ['modeler', ROLE_NAME.modeler],
  ['da', ROLE_NAME.da],
  ['owner', ROLE_NAME.owner],
  ['admin', ROLE_NAME.admin],
  ['auditor', ROLE_NAME.auditor],
];

const sysText = (systems: readonly string[]) => (systems.includes(ALL_SYSTEMS) ? ALL_SYSTEMS : systems.join(', '));

function RoleBadges({ me, id }: { me: Me; id: string }) {
  return (
    <span className="role-tag" id={id}>
      {me.roleNames.length ? (
        me.roleNames.map((n) => (
          <span className="badge" key={n}>
            {n}
          </span>
        ))
      ) : (
        <span className="faint">조회만</span>
      )}
    </span>
  );
}

function PermTable({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="u-mt-8">
        <button className="btn sm" id="p-perms-open" type="button" aria-expanded={open} aria-controls="p-perms" onClick={() => setOpen(!open)}>
          권한표 보기
        </button>
      </div>
      <div id="p-perms" hidden={!open}>
        {open && (
          <>
            <table className="tbl set-tbl u-mt-8">
              <thead>
                <tr>
                  <th>할 수 있는 일</th>
                  {COLS.map(([r, n]) => (
                    <th className="pm-r" key={r}>
                      {n}
                    </th>
                  ))}
                  <th className="pm-r">나</th>
                </tr>
              </thead>
              <tbody>
                {PERMS.map((p) => (
                  <tr key={p.id}>
                    <td>{p.n}</td>
                    {COLS.map(([r]) => (
                      <td className="pm-r" key={r}>
                        {p.roles.includes('*') || p.roles.includes(r) ? '●' : <span className="faint">—</span>}
                      </td>
                    ))}
                    <td className="pm-r">{me.can.includes(p.id) ? <b>●</b> : <span className="faint">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="caption muted u-mt-4">설정 › 권한표와 같은 데이터입니다. 범위(전체 · 담당 시스템 · 조회 범위)는 설정 › 권한표에서 봅니다.</div>
          </>
        )}
      </div>
    </>
  );
}

function Profile({ me }: { me: Me }) {
  const today = useToday();
  const d = daysLeft(me.until, today);
  return (
    <>
      <h3 className="set-sec first">계정</h3>
      <div className="set-row">
        <div className="l">
          <b>기본 정보</b>
          <span>조회 전용</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="p-name">이름</label>
            <input className="input" id="p-name" readOnly value={me.name} />
          </div>
          <div className="field">
            <label htmlFor="p-id">ID</label>
            <input className="input mono" id="p-id" readOnly value={me.id} />
          </div>
        </div>
        <div className="aside">
          <span>회사 · 부서 · 이름은 관리자가 바꿉니다.</span>
          <span>틀렸으면 관리자에게 수정을 요청하세요.</span>
        </div>
      </div>
      <h3 className="set-sec">역할</h3>
      <div className="set-row">
        <div className="l">
          <b>내 역할 · 담당 시스템</b>
          <span>조회 전용</span>
        </div>
        <div>
          <div className="u-mb-8" id="p-roles">
            {me.roleNames.length ? (
              me.roleNames.map((n, i) => (
                <span key={n}>
                  {i > 0 && ' '}
                  <span className="badge">{n}</span>
                </span>
              ))
            ) : (
              <span className="faint">조회만</span>
            )}
          </div>
          <div className="caption" id="p-sys">
            담당 시스템: {sysText(me.systems)}
          </div>
          <div className="u-mt-8" id="p-acct">
            <div>
              {ACCT_KIND[me.kind ?? 'in']}
              {me.until && (
                <>
                  {' · 사용 기한 '}
                  <b className="mono">{me.until}</b>
                  {d !== null && d <= 30 && (
                    <>
                      {' '}
                      <span className="badge b-warning">D-{d}</span>
                    </>
                  )}
                </>
              )}
            </div>
            <PermTable me={me} />
          </div>
        </div>
        <div className="aside">
          <span>자기 역할은 스스로 바꿀 수 없습니다.</span>
        </div>
      </div>
    </>
  );
}

function Security({ me }: { me: Me }) {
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
    <>
      <h3 className="set-sec first">인증</h3>
      <div className="set-row">
        <div className="l">
          <b>인증 방식</b>
        </div>
        <div id="sec-auth">
          <span className="badge">ID · 비밀번호</span> <span className="caption muted">이 시스템의 자체 계정입니다</span>
        </div>
        <div className="aside">
          <span>로그인 방식은 관리자가 정합니다.</span>
        </div>
      </div>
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
            <button className="btn primary" type="submit" aria-busy={busy || undefined}>
              비밀번호 변경
            </button>
            <span className="now-tag">바로 적용</span>
          </div>
        </form>
        <div className="aside">
          <span className="lastchg" id="sec-pwat">
            마지막 변경 {pwAt ?? '—'} · {AUTH_DEFAULTS.pwDays}일마다 바꿉니다
          </span>
          <span>바꾸면 다른 기기의 세션은 다시 로그인해야 합니다.</span>
        </div>
      </div>
    </>
  );
}

export function MyPage() {
  const me = useMeData();
  const [tab, setTab] = useHashTab(TABS);
  const guide = usePageGuide('mypage.html', tab);
  const np = useNotifyPrefs(tab === 'notify');
  // 복구 사본 수(#rc-n — 목업 탭 배지를 탭 글자 끝 숫자로)
  const [rcN, setRcN] = useState(0);
  useEffect(() => {
    let stop = false;
    void recoverStore()
      .list(me.id)
      .then((L) => !stop && setRcN(L.length));
    return () => {
      stop = true;
    };
  }, [me.id]);
  const tabs = TABS.map((t) => (t.id === 'recovery' && rcN ? { ...t, label: `${t.label} ${rcN}` } : t.id === 'notify' ? { ...t, dirty: np.n } : t));
  return (
    <>
      <div className="page-header mp-head">
        <span className="avatar" id="av" aria-hidden="true">
          {me.name.slice(0, 1)}
        </span>
        <h1 id="nm">{me.name}</h1>
        <RoleBadges me={me} id="rb" />
      </div>
      <TabList scope="mp" label="마이페이지" tabs={tabs} current={tab} onSelect={setTab} end={guide?.button} />
      {guide?.panel}
      <div className="scroll">
        <div className="pad">
          <TabPanel scope="mp" id={tab} className="set-wrap">
            {tab === 'security' ? <Security me={me} /> : tab === 'recovery' ? <RecoveryTab onCount={setRcN} /> : tab === 'notify' ? <NotifyTable p={np} /> : tab === 'mine' ? <MineTab /> : <Profile me={me} />}
          </TabPanel>
        </div>
      </div>
      <NotifyBar p={np} />
    </>
  );
}
