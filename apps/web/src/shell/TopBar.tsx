/**
 * 상단 바 — 목업 buildShell(app.js 3523~3543줄): [N] NeoDB │ 주 메뉴(표준 사전▾ · 모델 · 결재함 · 관리▾ 또는 감사 로그) │ 검색 · 바구니 · 알림 · 사용자.
 * 메뉴 표 · 권한 id는 nav/menu.ts, 판정은 accessFor(canUser). 숨김은 그리지 않고, 흐리게는 aria-disabled + 이유.
 * 기관 이름 · 결재 대기 건수 · 알림 · 바구니 건수는 그 API가 생기는 뒤 작업에서 붙인다.
 */
import { Link } from 'react-router';
import { useMeData, useToday } from '../context';
import { BASKET_PERM, resolveTopMenu, type ResolvedEntry, type ResolvedTop } from '../nav/menu';
import type { Family } from '../screens';
import { accessFor } from '../session/access';
import { DropMenu } from './DropMenu';
import { BellIcon, Icon, Mark, SearchIcon } from './icons';
import { DimLink } from './Reason';
import { UserMenu } from './UserMenu';
import { ORG_NAME } from '../lib/buildInfo';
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
          </Link>
        ),
      )}
    </>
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

export function TopBar({ family, pathname }: { family: Family | undefined; pathname: string }) {
  const me = useMeData();
  const today = useToday();
  const top = resolveTopMenu(me, today);
  const basket = accessFor(me, BASKET_PERM, today);
  const basketCount = useBasketCount();
  return (
    <header className="topbar">
      <Link className="brand" to="/" aria-label="NeoDB 홈" aria-current={family === 'home' ? 'page' : undefined}>
        <Mark />
        <span className="wm">NeoDB</span>
      </Link>
      <span className="org">{ORG_NAME}</span>
      <nav className="tmenu" aria-label="주 메뉴">
        {top.map((t) => (
          <TopItem key={t.key} item={t} on={t.family === family} pathname={pathname} />
        ))}
      </nav>
      <div className="spacer" />
      <button className="gsearch" id="gsearch" type="button" aria-haspopup="dialog" aria-label="전체 검색 (Ctrl+K)">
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
      <button className="iconbtn" id="btn-bell" type="button" aria-label="알림" aria-haspopup="true" aria-expanded="false">
        <BellIcon />
      </button>
      <UserMenu />
    </header>
  );
}
