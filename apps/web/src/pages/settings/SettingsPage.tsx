/**
 * 설정(SC-42) — 목업 settings.html. 이 작업은 ‘사용자 · 역할’ 탭만(기관 · 시스템 · 권한표 · 인증 방식 줄은 뒤 작업 — 조정자 판정 ②).
 * - 탭은 users 권한일 때만(15-rbac 113줄 — 역할 이름이 아니라 권한으로). 주소 #users · #user · #auth · ?tab=users · ?user=ID(206 ~ 210 · 511줄)
 * - 목록: iamListUsers 전체(useAllUsers) → 화면이 찾기 · 상태 칩으로 거른다(574 ~ 581줄). 행 클릭 · Enter → 오른쪽 패널
 * - 저장하지 않은 입력이 있으면: 다른 행 · [사용자 등록] → 확인 창, 다른 화면으로 이동(링크 · 뒤로 · 앞으로)은 useBlocker로 확인 창(TP109-04),
 *   창 닫기 · 새로고침 → 브라우저 떠나기 확인(BH-settings-085 · 141). 로그아웃 · 세션 만료로 가는 이동은 막지 않는다(TP109-09).
 *   확인 창이 열린 뒤 저장이 성공해 미저장 입력이 없어지면 막았던 이동을 그대로 이어 간다(proceed, TP109-10)
 * - 선택 계정은 한 번 정하면 고정(?user=ID, 없으면 나 아닌 첫 계정) — 목록이 다시 읽혀도 바뀌지 않고, 선택 계정이 목록에서 빠졌을 때만 다시 고른다.
 *   발급(등록 · 초기화) 응답 대기 중에는 빠져도 대상 그대로(TP109-08). 임시 비밀번호 창은 실제 선택(owner)에 묶여 선택이 바뀌면 값을 지운다
 * 함께 지키는 규칙 줄(155 · 156줄)은 다른 탭의 내용이라 그리지 않는다.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useBlocker, useSearchParams } from 'react-router';
import type { UserItem } from '@neodb/api-client';
import { ACCT_KIND, ROLE_NAME } from '@neodb/domain';
import { useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { isSessionExit } from '../../session/returnTo';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { TabList, TabPanel, useHashTab, type TabDef } from '../../shell/Tabs';
import { TempPasswordDialog, type TempPasswordHandle } from './TempPasswordDialog';
import { StatusBadges, UserPanel } from './UserPanel';
import { STATUS_CHIPS, STATUS_NAME, filterUsers, sysNames, systemOptions, type StatusChip } from './userRules';
import { useAllUsers, useListFailure } from './useUsers';

const USERS_TAB: TabDef = { id: 'users', label: '사용자 · 역할' };
/** 해시 별칭 — 목업 206줄 HASH_TAB 중 이 작업의 탭 */
const HASH_ALIAS: Readonly<Record<string, string>> = { user: 'users', auth: 'users' };
/** 임시 비밀번호 창의 owner — 등록 양식(계정 ID와 겹치지 않는 값) */
const NEW_OWNER = '#new';
const DISCARD_BODY = '이 계정에 저장하지 않은 입력이 있습니다. 버리면 되돌릴 수 없습니다.';

const pad = (n: number) => String(n).padStart(2, '0');
/** 마지막 접속 — 목업 lastOf(‘11/17 18:20’) 꼴, 없으면 ‘—’ */
function lastOf(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type Ask = { ok: string; run: () => void } | null;

function UsersTab() {
  const me = useMeData();
  const today = useToday();
  const [sp] = useSearchParams();
  const q = useAllUsers(true);
  const failure = useListFailure(q.error);
  const [uq, setUq] = useState('');
  const [ust, setUst] = useState<StatusChip>('');
  const [picked, setPicked] = useState<string | null>(() => sp.get('user'));
  const [mode, setMode] = useState<'view' | 'new'>('view');
  const [dirty, setDirty] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  /** 등록 · 비밀번호 초기화 응답 대기 중 — 패널 전환 · 목록 선택을 막는다(TP109-03) */
  const [issuing, setIssuing] = useState(false);
  const temp = useRef<TempPasswordHandle>(null);
  const onDirty = useCallback((d: boolean) => setDirty(d), []);

  /** 저장하지 않은 입력이 있으면 확인 뒤에 */
  const guard = (ok: string, run: () => void) => {
    if (!dirty) return run();
    setAsk({
      ok,
      run: () => {
        setDirty(false);
        run();
      },
    });
  };

  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [dirty]);
  // 다른 화면으로 이동(앱 안 링크 · 뒤로 · 앞으로) — 라우터가 멈추고 확인을 묻는다. 같은 화면 안(해시 탭 · 검색)은 막지 않는다
  // 로그아웃 · 세션 만료로 가는 이동(로그인 · 오류 안내)은 막지 않는다(TP109-09)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname && !isSessionExit(nextLocation.pathname),
  );
  // 확인 창이 열린 사이 저장이 성공해 미저장 입력이 없어지면 막았던 이동을 이어 간다(TP109-10). 저장 실패면 dirty 그대로 → 창 유지
  useEffect(() => {
    if (blocker.state === 'blocked' && !dirty) blocker.proceed();
  }, [blocker, dirty]);

  const list = q.data;
  // 선택 고정(TP109-08) — 선택이 없거나 목록에서 빠졌을 때만 다시 고른다. 발급 응답 대기 중에는 대상 그대로
  const fallback = list ? ((list.find((u) => u.id !== me.id) ?? list[0])?.id ?? null) : null;
  const present = !!list && !!picked && list.some((u) => u.id === picked);
  if (list && !present && !(issuing && picked) && picked !== fallback) setPicked(fallback);
  const shownSel = useRef<UserItem | null>(null);
  const live = (list && picked && list.find((u) => u.id === picked)) || null;
  const sel: UserItem | null = live ?? (issuing && shownSel.current?.id === picked ? shownSel.current : null);
  useEffect(() => {
    shownSel.current = sel;
  });

  if (failure) return failure.kind === 'session' ? null : <div className="pad u-danger">{failure.text}</div>;
  if (!list) return <div className="pad" aria-busy="true" />;
  const selId = sel?.id ?? null;
  const rows = filterUsers(list, uq, ust, today);
  const filtered = !!uq.trim() || !!ust;
  const choose = (id: string) => {
    if (issuing || (mode === 'view' && id === selId)) return;
    guard('버리고 이동', () => {
      setMode('view');
      setPicked(id);
    });
  };
  const onRowKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(id);
    }
  };
  const clearAll = () => {
    setUq('');
    setUst('');
  };

  return (
    <>
      <div className="page-body u-users">
        <div className="main">
          <div className="flex u-toolbar">
            <input className="input" id="u-q" type="search" placeholder="이름 · ID · 회사 · 부서 찾기" aria-label="사용자 찾기" value={uq} onChange={(e) => setUq(e.target.value)} />
            <span className="flex u-gap-8" id="u-st" role="group" aria-label="상태">
              {STATUS_CHIPS.map(([v, n]) => (
                <button key={v} type="button" className={`chip${ust === v ? ' on' : ''}`} aria-pressed={ust === v} onClick={() => setUst(v)}>
                  {n}
                </button>
              ))}
            </span>
            <span className="grow" />
            <button
              className="btn sm primary"
              id="u-new"
              type="button"
              aria-disabled={issuing || undefined}
              onClick={() => {
                if (issuing) return;
                guard('버리고 새로 등록', () => setMode('new'));
              }}
            >
              <Icon name="plus" />
              사용자 등록
            </button>
          </div>
          <div className="listhead" id="u-count">
            <b className="u-fg">{filtered ? `${list.length}명 중 ${rows.length}명` : `${rows.length}명`}</b>
            {filtered && (
              <span className="fchips">
                {uq.trim() && (
                  <button type="button" className="chip fchip" aria-label="검색어 지우기" onClick={() => setUq('')}>
                    검색: {uq.trim()}
                    <Icon name="x" size={12} />
                  </button>
                )}
                {ust && (
                  <button type="button" className="chip fchip" aria-label="상태 필터 지우기" onClick={() => setUst('')}>
                    상태: {STATUS_NAME[ust]}
                    <Icon name="x" size={12} />
                  </button>
                )}
                <button type="button" className="btn ghost sm" onClick={clearAll}>
                  모두 지우기
                </button>
              </span>
            )}
          </div>
          <div className="scroll">
            <table className="tbl flat" id="u-table" aria-busy={issuing || undefined}>
              <thead>
                <tr>
                  <th>이름</th>
                  <th>ID</th>
                  <th>회사 · 부서</th>
                  <th>역할</th>
                  <th>담당 시스템</th>
                  <th>인증</th>
                  <th>상태</th>
                  <th>마지막 접속</th>
                </tr>
              </thead>
              <tbody id="u-rows">
                {rows.map((u) => (
                  <tr
                    key={u.id}
                    data-u={u.id}
                    tabIndex={0}
                    className={`click${u.id === selId && mode !== 'new' ? ' sel' : ''}`}
                    aria-selected={u.id === selId && mode !== 'new'}
                    onClick={() => choose(u.id)}
                    onKeyDown={(e) => onRowKey(e, u.id)}
                  >
                    <td>
                      {u.name}
                      {u.id === me.id && <span className="caption muted"> (나)</span>} <span className="badge">{ACCT_KIND[u.kind]}</span>
                    </td>
                    <td className="mono">{u.id}</td>
                    <td>
                      {u.company || '—'} · {u.org || '—'}
                    </td>
                    <td>{u.roles.length ? u.roles.map((r) => ROLE_NAME[r]).join(' · ') : <span className="faint">조회만</span>}</td>
                    <td>{sysNames(u.systems)}</td>
                    <td>{u.auth === 'sso' ? 'SSO' : 'ID · 비밀번호'}</td>
                    <td>
                      <StatusBadges u={u} today={today} />
                    </td>
                    <td className="mono caption">{lastOf(u.lastLogin)}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr className="er none">
                    <td colSpan={8} className="caption muted u-tc u-p-24">
                      <span className="et">필터에 맞는 사용자가 없습니다</span>{' '}
                      <button type="button" className="btn sm ghost" onClick={clearAll}>
                        모두 지우기
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <aside className="rpanel open" id="pn-acct" aria-label="계정">
          {mode === 'new' || sel ? (
            <UserPanel
              key={mode === 'new' ? '#new' : sel!.id}
              user={mode === 'new' ? null : sel}
              users={list}
              meId={me.id}
              systems={systemOptions(list)}
              onDirty={onDirty}
              onCreated={(id) => {
                setDirty(false);
                setMode('view');
                setPicked(id);
              }}
              onCancel={() => {
                setDirty(false);
                setMode('view');
              }}
              openTemp={(forId, name, value) => temp.current?.open(forId, name, value)}
              onIssuing={setIssuing}
            />
          ) : (
            <div className="rp-body caption muted">사용자를 고르세요</div>
          )}
        </aside>
      </div>
      <TempPasswordDialog ref={temp} owner={mode === 'new' ? NEW_OWNER : selId} />
      {blocker.state === 'blocked' && (
        <ConfirmDialog
          title="저장하지 않은 입력"
          body={DISCARD_BODY}
          ok="버리고 이동"
          onCancel={() => blocker.reset()}
          onOk={() => {
            setDirty(false);
            blocker.proceed();
          }}
        />
      )}
      {ask && (
        <ConfirmDialog
          title="저장하지 않은 입력"
          body={DISCARD_BODY}
          ok={ask.ok}
          onCancel={() => setAsk(null)}
          onOk={() => {
            const run = ask.run;
            setAsk(null);
            run();
          }}
        />
      )}
    </>
  );
}

export function SettingsPage() {
  const me = useMeData();
  const today = useToday();
  const [sp] = useSearchParams();
  const tabs: TabDef[] = canNow(me, 'users', today) ? [USERS_TAB] : [];
  const [tab0, setTab] = useHashTab(tabs.length ? tabs : [USERS_TAB], HASH_ALIAS);
  // ?tab=users — 해시가 없을 때 그 탭(목업 207줄)
  const tab = sp.get('tab') && tabs.some((t) => t.id === sp.get('tab')) ? (sp.get('tab') as string) : tab0;
  return (
    <>
      <div className="page-header u-nb">
        <h1>설정</h1>
      </div>
      {tabs.length > 0 && (
        <>
          <TabList scope="st" label="설정" tabs={tabs} current={tab} onSelect={setTab} />
          <TabPanel scope="st" id={tab} className="st-pane">
            {tab === 'users' && <UsersTab />}
          </TabPanel>
        </>
      )}
    </>
  );
}
