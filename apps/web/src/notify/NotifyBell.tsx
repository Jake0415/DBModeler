/**
 * 상단 알림 센터(PN-52 · BH-_shell-030 ~ 037) — 목업 app.js #btn-bell · #pn-notif(3598 · 3703 ~ 3718줄).
 * 알림 글은 React 글자로만 넣는다(이스케이프). 목록은 열었을 때만 읽는다(useNotify).
 */
import { useEffect, useRef, useState, type MouseEvent, type UIEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { Notification } from '@neodb/api-client';
import { NOTIFY_CHIPS, type NotifyChip } from '@neodb/domain';
import { useApi, useMeData } from '../context';
import { fmtAt } from '../pages/approvals/apprRules';
import { actorRefused } from '../session/actor';
import { failureSentence } from '../session/failure';
import { ME_QUERY_KEY } from '../session/sessionIdentity';
import { BellIcon } from '../shell/icons';
import { useShellDialogs } from '../shell/ShellDialogs';
import { CROSS_ACTOR_TEXT } from '../shell/ShellWatch';
import { useToast, useToastCtl } from '../shell/Toast';
import { useGate } from './gate';
import { hrefTarget } from './rules';
import { flatItems, markLocal, notifyKeys, setUnread, useNotifyList, useUnread } from './useNotify';

const bellEl = () => document.getElementById('btn-bell');

function Panel({ chip, setChip, close }: { chip: NotifyChip; setChip: (c: NotifyChip) => void; close: () => void }) {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const dialogs = useShellDialogs();
  const unread = useUnread();
  const q = useNotifyList(chip);
  // [모두 읽음]의 ‘화면이 본 가장 새 알림’ — 칩으로 거르고 있어도 전체 목록에서
  const all = useNotifyList('all');
  const items = flatItems(q.data);
  useEffect(() => {
    if (q.error?.status === 401) void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
  }, [q.error, qc]);

  const read = async (body: { ids: string[] } | { all: true; upTo: string }) => {
    const r = await api.call('notifyMarkRead', { body });
    if (r.ok) {
      setUnread(qc, me.id, r.data.unread);
      const hit = 'ids' in body ? (n: Notification) => body.ids.includes(n.id) : (n: Notification) => Number(n.id) <= Number(body.upTo);
      markLocal(qc, me.id, hit);
    }
    return r;
  };
  const readAll = async () => {
    const upTo = flatItems(all.data)[0]?.id;
    if (!upTo) return;
    const r = await read({ all: true, upTo });
    if (!r.ok && !actorRefused(r)) toast(failureSentence('읽음으로 바꾸지 않았습니다', r.error), 'danger');
  };
  const onItem = (e: MouseEvent, n: Notification) => {
    if (!n.readAt) void read({ ids: [n.id] });
    const to = hrefTarget(n.href);
    if (to === 'about') {
      e.preventDefault();
      close();
      dialogs.open('about', bellEl);
    } else if (!to) e.preventDefault();
    else if (!(e.ctrlKey || e.metaKey || e.shiftKey)) close();
  };
  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (q.hasNextPage && !q.isFetchingNextPage && el.scrollHeight - el.scrollTop - el.clientHeight < 80) void q.fetchNextPage();
  };
  return (
    <>
      <div className="nh">
        <b>알림</b>
        <span className="badge">{unread ?? 0} 안 읽음</span>
        <span className="grow" />
        <button className="btn ghost sm" id="n-allread" type="button" onClick={() => void readAll()}>
          모두 읽음
        </button>
      </div>
      <div className="nf">
        {NOTIFY_CHIPS.map((c) => (
          <button key={c.chip} type="button" className={`chip${chip === c.chip ? ' on' : ''}`} aria-pressed={chip === c.chip} style={{ height: 24, fontSize: 12 }} onClick={() => setChip(c.chip)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="nlist" aria-busy={q.isFetching || undefined} onScroll={onScroll}>
        {q.error && !q.data ? (
          <div className="caption muted" style={{ padding: 24, textAlign: 'center' }}>
            {failureSentence('불러오지 못했습니다', q.error.status < 500 ? q.error.error : undefined)}{' '}
            <button className="btn sm ghost" type="button" onClick={() => void q.refetch()}>
              다시 시도
            </button>
          </div>
        ) : !q.data ? null : items.length ? (
          items.map((n) => {
            const to = hrefTarget(n.href);
            return (
              <Link key={n.id} className={`ni${n.readAt ? '' : ' unread'}`} to={to && to !== 'about' ? to.to : '#'} data-nid={n.id} onClick={(e) => onItem(e, n)}>
                <span className="ud" aria-hidden="true" />
                <span>
                  {!n.readAt && <span className="sr-only">안 읽음 </span>}
                  <div className="t">{n.title}</div>
                  <div className="m">{[n.body, fmtAt(n.at)].filter(Boolean).join(' · ')}</div>
                </span>
              </Link>
            );
          })
        ) : (
          <div className="caption muted" style={{ padding: 24, textAlign: 'center' }}>
            이 종류의 알림이 없습니다
          </div>
        )}
      </div>
      <div className="nfoot">
        <span className="caption muted">30일 보관 · 메일 알림은 결재선 담당자만</span>
        <Link to="/mypage#notify" onClick={close}>
          알림 설정
        </Link>
      </div>
    </>
  );
}

export function NotifyBell() {
  const me = useMeData();
  const qc = useQueryClient();
  const { show, dismiss } = useToastCtl();
  /** 계정 전환 안내 — 종을 다시 누르면 앞의 것을 닫고 새로 띄운다(F-1121 — 같은 토스트가 쌓이지 않게) */
  const crossToast = useRef(0);
  const unread = useUnread();
  const gate = useGate();
  const [want, setOpen] = useState(false);
  // 다른 사람으로 바뀌었(을 수 있)으면 그 순간 닫힌다 — 앞 사람 · 새 사람 알림을 모두 보이지 않게
  const open = want && gate === 'open';
  useEffect(() => {
    if (gate !== 'open') setOpen(false);
  }, [gate]);
  const [chip, setChip] = useState<NotifyChip>('all');
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  // 계정이 바뀌면 열린 패널을 닫는다
  useEffect(() => {
    setOpen(false);
    setChip('all');
  }, [me.id]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const toggle = () => {
    if (gate === 'switched') {
      if (crossToast.current) dismiss(crossToast.current);
      crossToast.current = show(CROSS_ACTOR_TEXT, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
    }
    if (gate !== 'open') return;
    // 닫혀 있던 동안의 목록은 옛 것 — 열 때마다 새로 읽는다
    if (!open) qc.removeQueries({ queryKey: notifyKeys.lists(me.id), type: 'inactive' });
    setOpen(!open);
  };
  return (
    <span
      className="wrap-contents"
      ref={wrap}
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        if (open && to && !e.currentTarget.contains(to)) setOpen(false);
      }}
    >
      <button ref={btn} className="iconbtn" id="btn-bell" type="button" aria-label={unread === null ? '알림' : `알림 ${unread}건`} aria-haspopup="true" aria-expanded={open} aria-controls={open ? 'pn-notif' : undefined} onClick={toggle}>
        <BellIcon />
        {!!unread && <span className="dot">{unread}</span>}
      </button>
      {open && (
        <div className="pop-menu npanel open" id="pn-notif" role="dialog" aria-label="알림">
          <Panel chip={chip} setChip={setChip} close={() => setOpen(false)} />
        </div>
      )}
    </span>
  );
}
