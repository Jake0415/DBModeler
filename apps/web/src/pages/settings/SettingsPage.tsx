/**
 * 설정(SC-42) — 목업 settings.html. ‘사용자 · 역할’ 탭 + ‘시스템’ 탭(SC-41 — system/SystemTab, T-P2-405). 기관 탭(org/OrgTab) · 권한표 탭(perms/PermsTab, T-P4-105 — 조회 전용, settings 권한일 때 맨 끝).
 * - 탭은 users 권한일 때만(15-rbac 113줄 — 역할 이름이 아니라 권한으로). 주소 #users · #user · #auth · ?tab=users · ?user=ID(206 ~ 210 · 511줄)
 * - 목록: iamListUsers 전체(useAllUsers) → 화면이 찾기 · 상태 칩으로 거른다(574 ~ 581줄). 행 클릭 · Enter → 오른쪽 패널
 * - 저장하지 않은 입력이 있으면: 다른 행 · [사용자 등록] → 확인 창, 다른 화면으로 이동(링크 · 뒤로 · 앞으로)은 useBlocker로 확인 창(TP109-04),
 *   창 닫기 · 새로고침 → 브라우저 떠나기 확인(BH-settings-085 · 141). 예외는 세션 종료 표지를 세운 이동(로그아웃 성공 · 401 처리)뿐 —
 *   경로(/login · /error)로 판정하지 않는다(session/sessionExit, TP109-09 · 14).
 *   확인 창이 열린 뒤 막았던 이동을 이어 가는 것(proceed)은 기존 계정 저장(PATCH) 성공뿐(TP109-10 · 15) — 등록 성공 · 발급이 끼면
 *   확인 창은 남기고 임시 비밀번호 창을 먼저 보인다(그동안 확인 창은 숨김, 창을 닫으면 다시 묻는다)
 * - 발급(등록 · 초기화)의 응답 · 임시 비밀번호는 이 페이지의 발급 보관소(issueVault)가 받는다 — 목록 오류 · 다시 읽기 · 선택 바뀜 · 패널 언마운트로
 *   버려지지 않는다(TP109-13). 목록 다시 읽기 실패는 받은 목록을 그대로 두고 오류 토스트로(처음 읽기 실패만 본문 글)
 * - 선택 계정 · 패널 모드는 결정 함수 하나(userRules decideSelection)가 렌더마다 정한다(TP109-17): 보이지 않은 발급 결과의 대상 >
 *   발급 대기 중 대상 고정 > 목록에 있는 선택 고정(TP109-08) > 창이 보이는 중 같은 목록 > 최신 목록의 나 아닌 첫 계정. 창이 보인 뒤 선택이 바뀌면 값을 지운다
 * - 보관소 수명(TP109-16) = 이 페이지 마운트 + 같은 세션 — 언마운트 · 세션 종료 표지 · 설정 요청의 세션 오류에서 폐기(늦은 응답은 버린다).
 *   세션 오류를 받은 렌더에서는 탭 내용(창 포함)을 그리지 않는다
 * - 발급 대기 중이거나 보이지 않은 발급 결과가 있으면 다른 화면으로의 이동(밀기 · 바꾸기 · 이력)도 미저장 확인과 같은 차단기로 묻는다(TP109-18)
 * 함께 지키는 규칙 줄(155 · 156줄)은 다른 탭의 내용이라 그리지 않는다.
 */
import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { Navigate, useBlocker, useLocation, useSearchParams, type Blocker } from 'react-router';
import { ACCT_KIND, ROLE_NAME, opsGoalSaveBlocked } from '@neodb/domain';
import { useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { leaveNeedsConfirm } from '../../session/sessionExit';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { TabList, TabPanel, useHashTab, type TabDef } from '../../shell/Tabs';
import { useToast } from '../../shell/Toast';
import { IssueVault, NEW_TARGET, useIssueSnap } from './issueVault';
import { TempPasswordDialog } from './TempPasswordDialog';
import { StatusBadges, UserPanel } from './UserPanel';
import { STATUS_CHIPS, STATUS_NAME, decideSelection, filterUsers, hasPending, sysNames, systemOptions, type StatusChip, type UserItem } from './userRules';
import { useAllUsers, useListFailure } from './useUsers';
import { useUserAdminRequests } from './useUserAdmin';
import { SystemTab } from './system/SystemTab';
import { SysDrafts } from './system/sysDrafts';
import { OrgTab } from './org/OrgTab';
import { PermsTab } from './perms/PermsTab';
import { GOAL_INPUT_ID, orgGoalBad, type InfoDraft, type OrgDraft, type OrgSync } from './org/orgRules';
import { AuthBar } from './AuthBar';
import type { MailDraft } from './authMailRules';
import { usePageGuide } from '../../shell/PageGuide';

const USERS_TAB: TabDef = { id: 'users', label: '사용자 · 역할' };
/** 시스템 탭(SC-41, T-P2-405) — settings 권한일 때 */
const SYS_TAB: TabDef = { id: 'sys', label: '시스템' };
/** 기관 탭(SC-40) — settings 권한일 때. T-P2-205는 ‘결재’ 절 최소분만 */
const ORG_TAB: TabDef = { id: 'org', label: '기관' };
/** 권한표 탭(15-rbac §2) — settings 권한일 때, 목업 순서 맨 끝 */
const PERMS_TAB: TabDef = { id: 'perms', label: '권한표' };
/** 해시 별칭 — 목업 206줄 HASH_TAB 중 이 작업의 탭 */
const HASH_ALIAS: Readonly<Record<string, string>> = { user: 'users', auth: 'users', system: 'sys' };
/** 옛 주소 — 검수 기준은 표준 사전 › 검수 기준(rules)으로 옮겼다(R-19 · BH-settings-003) */
const MOVED_TO_RULES = new Set(['rules', 'policy', 'exclude']);
const DISCARD_BODY = '이 계정에 저장하지 않은 입력이 있습니다. 버리면 되돌릴 수 없습니다.';
const SYS_TITLE = '저장하지 않은 변경';
const SYS_BODY = '시스템 설정에 저장하지 않은 변경이 있습니다. 버리면 되돌릴 수 없습니다.';
const ORG_BODY = '기관 설정에 저장하지 않은 변경이 있습니다. 버리면 되돌릴 수 없습니다.';

const pad = (n: number) => String(n).padStart(2, '0');
/** 마지막 접속 — 목업 lastOf(‘11/17 18:20’) 꼴, 없으면 ‘—’ */
function lastOf(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type Ask = { ok: string; run: () => void } | null;

/** 사용자 탭이 설정 페이지에 알리는 것 — 붙잡을 것(미저장 입력 · 발급 대기 · 보이지 않은 발급 결과) · 임시 비밀번호 창이 보이는 중 */
type UsersHold = { holding: boolean; tempOpen: boolean };
const NO_HOLD: UsersHold = { holding: false, tempOpen: false };
/** 설정 페이지 수준의 떠나기 확인(TP2405-R1-01) — 차단기 하나 · 사용자 탭의 알림 · 시스템 탭 초안 */
type Leave = { blocker: Blocker; report: (h: UsersHold) => void; drafts: SysDrafts; orgDirty: () => boolean };

function UsersTab({ vault, leave }: { vault: IssueVault; leave: Leave }) {
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const [sp] = useSearchParams();
  const q = useAllUsers(true);
  const failure = useListFailure(q.error);
  // ‘확인 대기’ 배지 · 칩 = 사용자 목록의 확인 대기 여부(pendingWait — D-141, 요청을 읽을 수 없는 다른 Admin에게도). 읽은 대기 요청은 보조(TP4104-04)
  const waitReqs = useUserAdminRequests(true).data;
  const [uq, setUq] = useState('');
  const [ust, setUst] = useState<StatusChip>('');
  const [picked, setPicked] = useState<string | null>(() => sp.get('user'));
  const [mode, setMode] = useState<'view' | 'new'>('view');
  const [dirty, setDirty] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const snap = useIssueSnap(vault);
  /** 등록 · 비밀번호 초기화 응답 대기 중 — 패널 전환 · 목록 선택을 막는다(TP109-03) */
  const issuing = !!snap.pending;
  const shown = snap.shown;
  /** 창이 실제로 보인 발급(seq) — 이보다 새 발급 결과는 ‘보이지 않은 결과’ */
  const [seenSeq, setSeenSeq] = useState(0);
  const unseen = shown && shown.seq !== seenSeq ? shown : null;
  // 설정 요청의 세션 오류(401 · 변경 전용 세션) — 보관소를 폐기하고 이 렌더부터 탭 내용을 그리지 않는다(TP109-16)
  const sessionEnded = failure?.kind === 'session';
  useLayoutEffect(() => {
    if (sessionEnded) vault.dispose();
  }, [sessionEnded, vault]);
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

  /** 떠나기 전에 물을 것 — 저장하지 않은 입력, 발급 대기 중, 보이지 않은 발급 결과(TP109-18) */
  // 창 닫기 · 새로고침 · 다른 화면으로 이동의 확인은 설정 페이지의 차단기 하나가 한다(TP2405-R1-01) — 여기서는 붙잡을 것만 알린다
  const holding = dirty || issuing || !!unseen;
  const { blocker, report, drafts, orgDirty } = leave;
  useLayoutEffect(() => () => report(NO_HOLD), [report]);
  // 기존 계정 저장(PATCH) 성공 — 확인 창이 열려 있으면 막았던 이동을 이어 간다(TP109-10). 등록 · 발급 성공은 여기로 오지 않는다(TP109-15).
  // 시스템 탭 초안이 남아 있으면 이어 가지 않고 확인 창(시스템 변경 문구)을 남긴다.
  // 알림 순간에는 판단하지 않는다(F-343 — 시스템 탭 TP2405-R3-01과 같은 방식): 라우터는 차단 상태를 바로 바꾸고 다시 그리기는 전환으로 미루므로
  // 그때 읽는 차단 상태는 옛것일 수 있다. ‘저장됨’만 전환으로 세우고, 그려진 최신 차단 상태를 보는 effect가 처리한다
  const [savedHit, setSavedHit] = useState(false);
  const onSaved = useCallback(() => startTransition(() => setSavedHit(true)), []);
  useEffect(() => {
    if (!savedHit) return;
    setSavedHit(false);
    if (blocker.state !== 'blocked') return;
    setDirty(false);
    if (drafts.size || orgDirty()) return;
    blocker.proceed();
  }, [savedHit, blocker, drafts, orgDirty]);

  // 목록 다시 읽기 실패 — 받은 목록이 있으면 그대로 두고 오류는 토스트로(한 번)
  const shownErr = useRef<unknown>(null);
  const hasList = !!q.data;
  useEffect(() => {
    if (!hasList || !failure || failure.kind === 'session' || shownErr.current === q.error) return;
    shownErr.current = q.error;
    toast(failure.text, 'danger');
  }, [hasList, failure, q.error, toast]);

  const list = q.data;
  // 선택 결정(TP109-17) — 결정 함수 하나가 렌더마다. 같은 렌더에 발급 결과와 새 목록이 함께 와도 순서와 무관하게 보이지 않은 결과가 우선
  const [seenList, setSeenList] = useState<UserItem[] | undefined>(undefined);
  const listChanged = !!list && list !== seenList;
  if (listChanged) setSeenList(list);
  const next = decideSelection({ list, pick: picked, mode, meId: me.id, pending: issuing, unseenFor: unseen?.forId ?? null, openFor: shown?.forId ?? null, listChanged });
  if (next.pick !== picked) setPicked(next.pick);
  if (next.mode !== mode) setMode(next.mode);
  const pick = next.pick;
  const curMode = next.mode;
  // 패널에 보일 계정 — 목록에 있으면 최신 값, 없으면(발급 대기 중 빠짐 · 등록 직후 목록 반영 전) 마지막으로 본 값 · 발급 결과의 계정
  const lastSel = useRef<UserItem | null>(null);
  const live = (list && pick && list.find((u) => u.id === pick)) || null;
  const sel: UserItem | null = live ?? (shown?.forId === pick ? shown.user : lastSel.current?.id === pick ? lastSel.current : null);
  useEffect(() => {
    lastSel.current = sel;
  });
  // 임시 비밀번호 창 — 보관소에 값이 있고 지금 선택이 발급 대상일 때. 창이 보인 뒤 선택이 바뀌면(어떤 경로든) 값을 지운다
  const owner = curMode === 'new' ? NEW_TARGET : pick;
  const tempOpen = !sessionEnded && !!shown && shown.forId === owner;
  useLayoutEffect(() => report({ holding, tempOpen }), [report, holding, tempOpen]);
  useLayoutEffect(() => {
    if (!shown) return;
    if (tempOpen) {
      if (seenSeq !== shown.seq) setSeenSeq(shown.seq);
    } else if (seenSeq === shown.seq) vault.close();
  });

  if (sessionEnded) return null;
  if (!list) {
    if (failure) return <div className="pad u-danger">{failure.text}</div>;
    return <div className="pad" aria-busy="true" />;
  }
  const selId = sel?.id ?? null;
  const rows = filterUsers(list, uq, ust, today, waitReqs);
  const filtered = !!uq.trim() || !!ust;
  const choose = (id: string) => {
    if (issuing || (curMode === 'view' && id === selId)) return;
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
      <AuthBar />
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
                    className={`click${u.id === selId && curMode !== 'new' ? ' sel' : ''}`}
                    aria-selected={u.id === selId && curMode !== 'new'}
                    onClick={() => choose(u.id)}
                    onKeyDown={(e) => onRowKey(e, u.id)}
                  >
                    <td>
                      {u.name}
                      {u.id === me.id && <span className="caption muted"> (나)</span>} <span className="badge">{ACCT_KIND[u.kind]}</span>
                      {hasPending(u, waitReqs) && (
                        <>
                          {' '}
                          <span className="badge b-warning" title="기관 담당자 확인을 기다리는 역할">
                            확인 대기
                          </span>
                        </>
                      )}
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
          {curMode === 'new' || sel ? (
            <UserPanel
              key={curMode === 'new' ? NEW_TARGET : sel!.id}
              user={curMode === 'new' ? null : sel}
              users={list}
              meId={me.id}
              systems={systemOptions(list)}
              onDirty={onDirty}
              onCancel={() => {
                setDirty(false);
                setMode('view');
              }}
              vault={vault}
              onSaved={onSaved}
            />
          ) : (
            <div className="rp-body caption muted">사용자를 고르세요</div>
          )}
        </aside>
      </div>
      <TempPasswordDialog name={tempOpen ? shown!.user.name : null} value={tempOpen ? vault.value() : null} onClose={() => vault.close()} />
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
  const toast = useToast();
  // 발급 보관소 — 설정 페이지 수준(사용자 탭 · 목록 · 패널이 바뀌거나 사라져도 응답 · 값을 받는다)
  const [vault] = useState(() => new IssueVault());
  // 보관소 수명 = 이 페이지 마운트 — 떠나면(언마운트) 폐기, 다시 마운트되면 새 세대로(TP109-16)
  useLayoutEffect(() => {
    vault.attach();
    return () => vault.dispose();
  }, [vault]);
  const me = useMeData();
  const today = useToday();
  const [sp] = useSearchParams();
  const loc = useLocation();
  // 시스템 탭의 저장 전 편집값(시스템별 초안 — 마지막 입력 · 요청 중인 값 · 서버 기준값) — 탭 · 시스템을 바꿨다 돌아와도 남는다
  // (BH-settings-045 · 048 · 052, TP2405-R2-01). 이 페이지를 떠나면 버린다. 초안 수가 바뀌면 다시 그린다(확인 창 문구)
  const [sysDrafts] = useState(() => new SysDrafts());
  const sysCount = useSyncExternalStore(sysDrafts.subscribe, () => sysDrafts.size);
  // 페이지가 내려가면 409 뒤 서버 값 확인 감시를 끝내고, 그 뒤 늦은 409가 감시를 등록하지 못하게(F-1520). 다시 올라오면(StrictMode) 평소대로
  useEffect(() => {
    sysDrafts.revive();
    return () => sysDrafts.dispose();
  }, [sysDrafts]);
  // 떠나기 확인은 이 페이지 하나에서(TP2405-R1-01) — 사용자 탭이 알리는 붙잡을 것(미저장 입력 · 발급 대기 · 보이지 않은 발급 결과, TP109-18)
  // 또는 시스템 탭 초안이 있으면, 어느 탭에 있든 창 닫기 · 새로고침은 브라우저 확인, 다른 화면으로 이동은 확인 창
  const [uh, setUh] = useState<UsersHold>(NO_HOLD);
  const report = useCallback((h: UsersHold) => setUh((p) => (p.holding === h.holding && p.tempOpen === h.tempOpen ? p : h)), []);
  const hold = useRef(false);
  hold.current = uh.holding;
  // 기관 탭(결재 정책) 편집값 — 탭을 바꿔도 남고, 이 페이지를 떠나면 버린다
  const [orgDraft, setOrgDraft] = useState<OrgDraft | null>(null);
  // 기관 탭의 저장 · 409 정리 상태(잠금) — 탭을 오가도 남아, 최신 정책을 받기 전에는 돌아와도 잠겨 있다(TP2205-R2-01)
  const [orgSync, setOrgSync] = useState<OrgSync>(null);
  // 기관 정보(기관명 · 기관 사전 이름) 편집값 — 결재 정책과 같은 저장 바(T-P4-103)
  const [orgInfo, setOrgInfo] = useState<InfoDraft | null>(null);
  // 기관 탭 메일 알림(SMTP 서버 · 발신 주소) 편집값 — 같은 저장 바(T-P4-304 · F-779)
  const [orgMail, setOrgMail] = useState<MailDraft | null>(null);
  const orgRef = useRef(false);
  orgRef.current = !!orgDraft || !!orgInfo || !!orgMail;
  const orgDirty = useCallback(() => orgRef.current, []);
  const needsConfirm = () => hold.current || sysDrafts.size > 0 || orgRef.current;
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (!hold.current && !sysDrafts.size && !orgRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [sysDrafts]);
  // 다른 화면으로 이동(앱 안 링크 · 뒤로 · 앞으로) — 라우터가 멈추고 확인을 묻는다. 같은 화면 안(해시 탭 · 검색)과 세션 종료 표지 이동은 묻지 않는다
  const blocker = useBlocker((args) => leaveNeedsConfirm(needsConfirm(), args));
  // 시스템 저장 성공으로 초안이 0이 되면(TP2405-R2-02) — 막힌 이동이 있고 사용자 탭에 붙잡을 것도 없으면 확인 창을 닫고 이어 간다.
  // 저장 실패는 여기로 오지 않는다(확인 창 그대로).
  // 알림 순간에는 판단하지 않는다(TP2405-R3-01) — 라우터는 차단 상태를 바로 바꾸고 다시 그리기는 전환(startTransition)으로 미루므로
  // 그때 보이는 차단 상태는 옛것일 수 있다. ‘초안이 비었다’만 상태로 남기고, 그려진 최신 차단 상태를 보는 effect가 처리한다.
  // 표시도 전환으로 세운다 — 라우터의 미뤄진 차단 변화와 같은 렌더에 함께 그려지게(옛 ‘막힘’과 섞이지 않게).
  // 알림은 상태만 바꾸므로 저장 흐름(저장 결과 캐시 반영)을 끊지 않는다
  const [drained, setDrained] = useState(false);
  useEffect(() => sysDrafts.onDrained(() => startTransition(() => setDrained(true))), [sysDrafts]);
  useEffect(() => {
    if (!drained) return;
    // 그 뒤 새 초안이 생겼으면 이 표시는 끝 — 다음 이동은 다시 묻는다
    if (sysCount > 0) return setDrained(false);
    // 아직 막힌 이동이 그려지지 않았으면 기다린다(막힌 직후 렌더 전에 저장이 끝난 경우)
    if (blocker.state !== 'blocked') return;
    setDrained(false);
    // 사용자 탭에 붙잡을 것이 있으면 확인 창을 남긴다(이어 가기는 계정 저장 성공이 맡는다, TP109-10)
    if (!uh.holding && !orgRef.current) blocker.proceed();
  }, [drained, sysCount, blocker, uh.holding]);
  const leave: Leave = { blocker, report, drafts: sysDrafts, orgDirty };
  // 확인 창 문구 — 사용자 탭에 붙잡을 것이 있으면(또는 시스템 초안이 없으면) 계정 입력 문구, 시스템 초안만 있으면 시스템 변경 문구
  const sysOnly = !uh.holding && sysCount > 0;
  const orgOnly = !uh.holding && !sysCount && (!!orgDraft || !!orgInfo || !!orgMail);
  // 탭 점 표시 — 기관 · 시스템 탭에 저장하지 않은 변경 n건(BH-settings-004)
  const orgN = Object.keys(orgDraft ?? {}).length + Object.keys(orgInfo ?? {}).length + Object.keys(orgMail ?? {}).length;
  // 탭은 권한으로(15-rbac 113줄). 보이는 순서는 목업(기관 · 시스템 · 사용자 · 역할 · 권한표), 해시가 없을 때 여는 탭은 아래 byDefault
  const tabs: TabDef[] = [...(canNow(me, 'settings', today) ? [{ ...ORG_TAB, dirty: orgN }, { ...SYS_TAB, dirty: sysCount }] : []), ...(canNow(me, 'users', today) ? [USERS_TAB] : []), ...(canNow(me, 'settings', today) ? [PERMS_TAB] : [])];
  // 해시가 없으면 목업처럼 볼 수 있는 첫 탭(기관 — MS-settings-1). 사용자를 가리키는 주소(?user= — 알림 · 홈 링크)는 사용자 · 역할 탭
  const byDefault = sp.has('user') ? [...tabs].sort((a, b) => Number(b.id === 'users') - Number(a.id === 'users')) : tabs;
  const [tab0, setTab] = useHashTab(byDefault.length ? byDefault : [USERS_TAB], HASH_ALIAS);
  // 해시가 우선(#sys · #system · #users …, 목업 206 ~ 209줄) — 맞는 해시가 없을 때만 ?tab=users(목업 207줄).
  // 탭 클릭은 해시를 바꾸므로 주소와 활성 탭이 함께 바뀐다(TP2405-03)
  const h = loc.hash.replace(/^#/, '');
  const hashTab = Object.prototype.hasOwnProperty.call(HASH_ALIAS, h) ? HASH_ALIAS[h]! : h;
  const qTab = sp.get('tab');
  const tab = !tabs.some((t) => t.id === hashTab) && qTab && tabs.some((t) => t.id === qTab) ? qTab : tab0;
  const guide = usePageGuide('settings.html', tab);
  // 저장 전 검사(목업 saveAll R-01 — BH-settings-029 · TP5005-03): 시스템 탭에서 저장해도 기관 탭에 범위 밖 운영 목표가 남아 있으면 아무것도 보내지 않고
  // 기관 탭을 열어 첫 오류 칸으로 옮긴다. 포커스는 기관 탭이 그려진 뒤(아래 effect)
  const goalFocus = useRef<string | null>(null);
  const orgGoalHold = (): boolean => {
    const bad = orgGoalBad(orgDraft);
    if (!bad.length) return false;
    goalFocus.current = GOAL_INPUT_ID[bad[0]!];
    setTab('org');
    toast(opsGoalSaveBlocked(bad.length), 'danger');
    return true;
  };
  useEffect(() => {
    if (tab !== 'org' || !goalFocus.current) return;
    const id = goalFocus.current;
    let left = 30;
    let raf = 0;
    const tryFocus = () => {
      const el = document.getElementById(id);
      if (el) {
        goalFocus.current = null;
        el.focus();
      } else if (left-- > 0) raf = requestAnimationFrame(tryFocus);
    };
    tryFocus();
    return () => cancelAnimationFrame(raf);
  }, [tab]);
  if (MOVED_TO_RULES.has(h)) return <Navigate to="/rules" replace />;
  return (
    <>
      <div className="page-header u-nb">
        <h1>설정</h1>
      </div>
      {tabs.length > 0 && (
        <>
          <TabList scope="st" label="설정" tabs={tabs} current={tab} onSelect={setTab} end={guide?.button} />
          {guide?.panel}
          <TabPanel scope="st" id={tab} className="st-pane">
            {tab === 'users' && <UsersTab vault={vault} leave={leave} />}
            {tab === 'sys' && <SystemTab drafts={sysDrafts} orgHold={orgGoalHold} />}
            {tab === 'perms' && <PermsTab />}
            {tab === 'org' && <OrgTab draft={orgDraft} setDraft={setOrgDraft} sync={orgSync} setSync={setOrgSync} info={orgInfo} setInfo={setOrgInfo} mail={orgMail} setMail={setOrgMail} />}
          </TabPanel>
        </>
      )}
      {/* 막힌 이동의 확인 창 하나(어느 탭에서든) — 임시 비밀번호 창이 보이는 동안은 숨김(닫으면 다시 묻는다, TP109-15) */}
      {blocker.state === 'blocked' && !uh.tempOpen && (
        <ConfirmDialog
          title={sysOnly || orgOnly ? SYS_TITLE : '저장하지 않은 입력'}
          body={sysOnly ? SYS_BODY : orgOnly ? ORG_BODY : DISCARD_BODY}
          ok="버리고 이동"
          onCancel={() => blocker.reset()}
          onOk={() => {
            sysDrafts.clear();
            setOrgDraft(null);
            setOrgInfo(null);
            setOrgMail(null);
            blocker.proceed();
          }}
        />
      )}
    </>
  );
}
