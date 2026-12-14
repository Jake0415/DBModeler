/**
 * 상단 바 — 목업 buildShell(app.js 3523~3543줄): [N] NeoDB │ 주 메뉴(표준 사전▾ · 모델 · 결재함 · 관리▾ 또는 감사 로그) │ 검색 · 바구니 · 알림 · 사용자.
 * 메뉴 표 · 권한 id는 nav/menu.ts, 판정은 accessFor(canUser). 숨김은 그리지 않고, 흐리게는 aria-disabled + 이유.
 * 결재함 = 내 차례 건수 · 기한 넘김 점(BH-_shell-008 ~ 010 — 결재함 목록 대기함으로 센다, 결재 처리 뒤 ['approvals', 'list'] 무효화로 다시 셈).
 * 전체 검색 단추 = 검색 창(ShellDialogs, BH-_shell-019). 알림 종 · 패널 = notify/NotifyBell(T-P3-703).
 */
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useApi, useApprToday, useMeData, useToday } from '../context';
import { docLate, hasQueue } from '../pages/approvals/apprRules';
import { useShellDialogs } from './ShellDialogs';
import { BASKET_PERM, resolveTopMenu, type ResolvedEntry, type ResolvedTop } from '../nav/menu';
import type { Family } from '../screens';
import { accessFor } from '../session/access';
import { DropMenu } from './DropMenu';
import { NotifyBell } from '../notify/NotifyBell';
import { Icon, Mark, SearchIcon } from './icons';
import { DimLink } from './Reason';
import { UserMenu } from './UserMenu';
import { ORG_NAME } from '../lib/buildInfo';
import { orgApi, type OrgInfo } from '../pages/settings/org/orgApi';
import { useBasket } from '../pages/dictionary/request/basketStore';

function MenuItems({ items, pathname, close }: { items: ResolvedEntry[]; pathname: string; close: () => void }) {
  return (
    <>
      {items.map((e, i) =>
        e === 'sep' ? (
          <div className="sep" key={`sep-${i}`} />
        ) : e.access.state === 'dim' ? (
          <DimLink className="mi" reason={e.access.reason} key={e.to}>
            {e.label}
          </DimLink>
        ) : (
          <Link className={`mi${pathname === e.to ? ' on' : ''}`} to={e.to} aria-current={pathname === e.to ? 'page' : undefined} onClick={close} key={e.to}>
            {e.label}
            {e.to === '/candidates' && <CandCount />}
          </Link>
        ),
      )}
    </>
  );
}

/** ‘후보 큐’ 옆 판단 대기 건수(BH-_shell-005 — 목업 app.js 3585 candOpenCount) — 메뉴를 열 때 센다. 0건 · 못 읽음이면 없음 */
function CandCount() {
  const me = useMeData();
  const api = useApi();
  const q = useQuery({
    queryKey: ['candidates', 'top-count', me.id],
    queryFn: async ({ signal }) => {
      const r = await api.call('candidatesList', { query: { state: 'open', limit: 1 }, signal });
      if (!r.ok) throw new Error(String(r.status));
      return r.data.counts.open;
    },
    retry: false,
  });
  return q.data ? <span className="mcount">{q.data}</span> : null;
}

/** 결재함 내 차례 건수 · 기한 넘김 — 목업 queueCount · myQueue(…).some(docLate)(app.js 3575줄) */
function useApprQueue(): { n: number; late: boolean } {
  const me = useMeData();
  const api = useApi();
  const today = useToday();
  const apprDay = useApprToday(); // 기한 넘김 = 결재 날짜(KST), 권한(hasQueue)은 공용 오늘(TP4107-R05)
  const q = useQuery({
    queryKey: ['approvals', 'list', 'top-count', me.id],
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsList', { query: { box: 'queue', limit: 200 }, signal });
      if (!r.ok) throw new Error(String(r.status));
      return r.data.items.filter((d) => d.myTurn);
    },
    // 결재 역할이 없으면 내 차례가 늘 0 — 대기함을 묻지 않는다(목업 myQueue = 빈 목록, 결재함 화면의 box=queue 미요청 계약 MD-22)
    enabled: hasQueue(me, today),
    retry: false,
  });
  const mine = q.data ?? [];
  return { n: mine.length, late: mine.some((d) => docLate(d, apprDay)) };
}

function ApprLink({ item, on, pathname }: { item: ResolvedTop; on: boolean; pathname: string }) {
  const { n, late } = useApprQueue();
  const current = on ? (pathname === item.to ? 'page' : 'true') : undefined;
  return (
    <Link className={`tm${on ? ' on' : ''}`} to={item.to!} id="tm-appr" aria-current={current} aria-label={`결재함${n ? ` 내 차례 ${n}건` : ''}${late ? ', 기한 넘김 있음' : ''}`}>
      {item.label}
      {n > 0 && <span className="tcount">{n}</span>}
      {late && <span className="tlate" title="기한을 넘긴 결재가 있습니다" />}
    </Link>
  );
}

function TopItem({ item, on, pathname }: { item: ResolvedTop; on: boolean; pathname: string }) {
  const a = item.access;
  if (a.state === 'hidden') return null;
  if (item.items) {
    return (
      <DropMenu
        buttonClass="tm"
        current={on}
        dimReason={a.state === 'dim' ? a.reason : undefined}
        label={
          <>
            {item.label}
            <Icon name="down" size={12} />
          </>
        }
      >
        {(close) => <MenuItems items={item.items!} pathname={pathname} close={close} />}
      </DropMenu>
    );
  }
  if (a.state === 'dim') return <DimLink className="tm" reason={a.reason}>{item.label}</DimLink>;
  if (item.key === 'appr') return <ApprLink item={item} on={on} pathname={pathname} />;
  // 목업 cur(): 그 화면이면 page, 같은 묶음의 다른 화면이면 true
  const current = on ? (pathname === item.to ? 'page' : 'true') : undefined;
  return (
    <Link className={`tm${on ? ' on' : ''}`} to={item.to!} aria-current={current}>
      {item.label}
    </Link>
  );
}

/** 바구니에 담긴 건수 — 사용자별 바구니 저장소(사전 바구니 · 직접 등록이 담음). 같은 탭 · 다른 탭의 변경을 따라간다(BH-_shell-027 · BH-dictionary-012) */
export function useBasketCount(): number {
  const me = useMeData();
  return useBasket(me.id)[0].items.length;
}

/** 표준 사전 바구니 버튼 — 목업 app.js 3539줄: 문구에 건수, 0건이면 점 없음(BH-_shell-027) */
export function BasketLink({ count }: { count: number }) {
  return (
    <Link className="iconbtn" id="btn-basket" to="/dictionary?basket=1" aria-label={`표준 사전 바구니 ${count}건 — 열어서 신청하기`} title={`사전 바구니 ${count}건`}>
      <Icon name="basket" />
      {count > 0 && <span className="dot">{count}</span>}
    </Link>
  );
}

/** 설정 › 기관의 기관 정보와 같은 쿼리 키(OrgTab INFO_KEY) — 저장하면 그 화면이 setQueryData로 바로 바꿔 상단 바에도 곧장 반영된다(F-1364) */
export const ORG_INFO_KEY = ['org', 'info'] as const;

/** 상단 바 기관명 — orgGetInfo(dict.view). 읽기 전 · 실패 · 권한 없음은 빌드 설정값(ORG_NAME) */
function useOrgName(enabled: boolean): string {
  const api = useApi();
  const q = useQuery<OrgInfo>({
    queryKey: ORG_INFO_KEY,
    enabled,
    retry: false,
    // 화면을 옮길 때마다 다시 읽지 않는다 — 저장은 설정 › 기관이 같은 키에 setQueryData로 바로 넣는다
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await orgApi.getInfo(api, signal);
      if (!r.ok) throw new Error(r.error.message);
      return r.data;
    },
  });
  return q.data?.name.trim() || ORG_NAME;
}

export function TopBar({ family, pathname }: { family: Family | undefined; pathname: string }) {
  const me = useMeData();
  const today = useToday();
  const top = resolveTopMenu(me, today);
  const basket = accessFor(me, BASKET_PERM, today);
  const basketCount = useBasketCount();
  const dialogs = useShellDialogs();
  const orgName = useOrgName(accessFor(me, 'dict.view', today).state === 'show');
  return (
    <header className="topbar">
      <Link className="brand" to="/" aria-label="NeoDB 홈" aria-current={family === 'home' ? 'page' : undefined}>
        <Mark />
        <span className="wm">NeoDB</span>
      </Link>
      <span className="org">{orgName}</span>
      <nav className="tmenu" aria-label="주 메뉴">
        {top.map((t) => (
          <TopItem key={t.key} item={t} on={t.family === family} pathname={pathname} />
        ))}
      </nav>
      <div className="spacer" />
      <button className="gsearch" id="gsearch" type="button" aria-haspopup="dialog" aria-label="전체 검색 (Ctrl+K)" onClick={() => dialogs.open('search')}>
        <SearchIcon />
        <span>검색</span>
        <kbd>Ctrl K</kbd>
      </button>
      {basket.state === 'show' && (
        <BasketLink count={basketCount} />
      )}
      {basket.state === 'dim' && (
        <DimLink className="iconbtn" label="표준 사전 바구니" reason={basket.reason}>
          <Icon name="basket" />
        </DimLink>
      )}
      <NotifyBell />
      <UserMenu />
    </header>
  );
}
