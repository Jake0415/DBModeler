/**
 * 밑줄 탭 — 01 디자인 가이드 §6.3(화면 안 구역 전환 = `.tabs`), 목업 app.js 3789줄(data-tabscope). 접근성: role=tablist · tab · tabpanel,
 * aria-selected, 지금 탭만 Tab 키로(나머지는 화살표 · Home · End). 주소 해시(#탭 이름)로 바로 열고, 탭을 바꾸면 해시를 바꾼다(기록은 바꿔 끼움).
 */
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';

export interface TabDef {
  id: string;
  label: string;
  /** 저장하지 않은 변경 건수 — 탭에 점 + 이름(목업 mypage.html refreshBar) */
  dirty?: number;
}

/** 주소 해시 → 탭(글자로 비교, 별칭 표 → 탭). 맞는 탭이 없으면 첫 탭 */
export function tabFromHash(hash: string, tabs: readonly TabDef[], alias: Readonly<Record<string, string>> = {}): string {
  const h = hash.replace(/^#/, '');
  const want = Object.prototype.hasOwnProperty.call(alias, h) ? alias[h]! : h;
  return tabs.some((t) => t.id === want) ? want : tabs[0]!.id;
}

/** 지금 탭 + 바꾸기(해시를 바꿔 끼운다 — 검색 값은 그대로) */
export function useHashTab(tabs: readonly TabDef[], alias: Readonly<Record<string, string>> = {}): [string, (id: string) => void] {
  const loc = useLocation();
  const nav = useNavigate();
  const current = tabFromHash(loc.hash, tabs, alias);
  const select = (id: string) => void nav({ pathname: loc.pathname, search: loc.search, hash: `#${id}` }, { replace: true });
  return [current, select];
}

const tabId = (scope: string, id: string) => `${scope}-tab-${id}`;
const paneId = (scope: string, id: string) => `${scope}-pane-${id}`;

/** end = 탭 줄 오른쪽 끝에 붙일 것(화면 안내 단추 — BH-_shell-053) */
export function TabList({ scope, label, tabs, current, onSelect, end }: { scope: string; label: string; tabs: readonly TabDef[]; current: string; onSelect: (id: string) => void; end?: ReactNode }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = tabs.length;
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    const t = tabs[to]!;
    onSelect(t.id);
    refs.current[t.id]?.focus();
  };
  return (
    <div className="tabs page-tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => {
        const on = t.id === current;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={tabId(scope, t.id)}
            aria-selected={on}
            aria-controls={paneId(scope, t.id)}
            tabIndex={on ? 0 : -1}
            className={[on && 'on', t.dirty && 'dirty'].filter(Boolean).join(' ') || undefined}
            title={t.dirty ? `저장하지 않은 변경 ${t.dirty}건` : undefined}
            aria-label={t.dirty ? `${t.label} — 저장하지 않은 변경 ${t.dirty}건` : undefined}
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.label}
            {!!t.dirty && <span className="tabdot" aria-hidden="true" />}
          </button>
        );
      })}
      {end}
    </div>
  );
}

export function TabPanel({ scope, id, className, children }: { scope: string; id: string; className?: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={paneId(scope, id)} aria-labelledby={tabId(scope, id)} className={`pane on${className ? ` ${className}` : ''}`}>
      {children}
    </div>
  );
}
