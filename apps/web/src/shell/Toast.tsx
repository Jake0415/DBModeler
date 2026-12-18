/**
 * 토스트 — 목업 app.js 3720줄 toast · 01 디자인 가이드 §6.7(오른쪽 아래 · 성공에 경고 아이콘 금지 · 오류는 수동 닫기) · §11.2 문장.
 * 셸(Shell)에 하나 두고 모든 화면이 useToast()로 쓴다. 글은 React 글자로만 넣는다(사람이 친 이름 · 사유가 HTML로 해석되지 않게 — 목업 toastSafe).
 * - success · info: role=status, 4초 뒤 닫힘 — 단추가 있으면 12초 + [닫기](포인터 · 포커스가 올라 있는 동안 멈춤 — 목업 E7 · 3728 ~ 3735)
 * - danger: role=alert, [닫기]로만 닫힘
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { safeReturnTo } from '../session/returnTo';
import { Icon, type IconName } from './icons';

export type ToastType = 'success' | 'info' | 'danger';
/** 토스트 안 단추(목업 toast의 actions — [실행 취소] · [다시 시도] · [새로고침]). 누르면 토스트를 닫고 동작한다 */
export interface ToastAction {
  label: string;
  fn: () => void;
  /** 누른 뒤에도 토스트를 닫지 않는다 — 동작이 결과를 확인한 뒤 스스로 닫는다(세션 [계속 쓰기] — 서버 확인 뒤 · TP4004-01) */
  stay?: boolean;
}
interface ToastItem {
  id: number;
  text: string;
  type: ToastType;
  actions?: ToastAction[];
  /** 저절로 닫지 않음([닫기]로만) — 읽을 글이 긴 목록 토스트(T-P2-504 빠진 행 전부) */
  sticky?: boolean;
  /** 12초 표시 + [닫기](목업 app.js 3728 ~ 3735 — 단추 있는 토스트는 모두, F-646) */
  hold?: boolean;
  /** 같은 이름의 토스트는 하나만 — 새로 띄우면 앞의 것을 바꾼다(계정 전환 안내 — F-1121 · TP6G6B4-02) */
  key?: string;
}
const HOLD_MS = 12000;
type Show = (text: string, type?: ToastType, actions?: ToastAction[], opts?: { sticky?: boolean; key?: string }) => void;
/** 셸 안에서 쓰는 띄우기 — 띄운 토스트 번호를 돌려준다(flash 토스트를 화면을 떠날 때 닫으려고) */
type ShowId = (text: string, type?: ToastType, actions?: ToastAction[], opts?: { sticky?: boolean; hold?: boolean; key?: string }) => number;

const ShowContext = createContext<ShowId>(() => 0);
const ListContext = createContext<{ items: ToastItem[]; dismiss: (id: number) => void }>({ items: [], dismiss: () => {} });

/** 토스트 띄우기 — 셸 밖(로그인 · 오류 화면)에서는 아무것도 하지 않는다 */
export const useToast = (): Show => useContext(ShowContext);
/** 셸 안에서 띄운 토스트를 직접 닫아야 하는 쪽(세션 만료 알림 — BH-_shell-061) — 띄우기(번호를 돌려줌) · 닫기 */
export function useToastCtl(): { show: ShowId; dismiss: (id: number) => void } {
  const show = useContext(ShowContext);
  const { dismiss } = useContext(ListContext);
  return { show, dismiss };
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const show = useCallback<ShowId>((text, type = 'success', actions, opts) => {
    seq.current += 1;
    const id = seq.current;
    const key = opts?.key;
    setItems((xs) => [
      ...(key ? xs.filter((x) => x.key !== key) : xs),
      { id, text, type, ...(actions?.length ? { actions } : {}), ...(opts?.sticky ? { sticky: true } : {}), ...(opts?.hold || actions?.length ? { hold: true } : {}), ...(key ? { key } : {}) },
    ]);
    return id;
  }, []);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const list = useMemo(() => ({ items, dismiss }), [items, dismiss]);
  return (
    <ShowContext.Provider value={show}>
      <ListContext.Provider value={list}>{children}</ListContext.Provider>
    </ShowContext.Provider>
  );
}

const MARK: Record<ToastType, { icon: IconName; color: string }> = {
  success: { icon: 'check', color: 'var(--success)' },
  info: { icon: 'info', color: 'var(--fg-3)' },
  danger: { icon: 'err', color: 'var(--danger)' },
};
const AUTO_MS = 4000;

/** more = 토스트 안 [label] 단추가 여는 전체 글(저절로 닫지 않는 토스트) — 알림은 짧게 두고 전부는 눌러서 본다 */
/** go = 토스트 안 [label] 단추가 여는 앱 안 화면(목업 flash의 { label, fn: navGo } — 예: [복구 사본 보기] → /mypage#recovery, BH-model-503) */
type FlashGo = { label: string; to: string };
type Flash = { text: string; type: ToastType; more?: { label: string; text: string }; go?: FlashGo };

/**
 * 이동 뒤에 띄울 토스트(목업 flash — login.html 106줄) — 셸 밖(로그인 화면)에서 셸 화면으로 갈 때 이동 상태(navigation state)에 싣는다.
 * 셸이 그 화면을 그린 뒤 한 번 띄우고 상태에서 지운다(새로 고침 · 뒤로 가기에서 다시 뜨지 않게).
 * 도착한 화면(경로)을 떠나면 그 토스트를 닫는다(TP113F-04 — 목업은 도착 화면에서 한 번, 다른 화면으로 새지 않게).
 */
export function flashState(text: string, type: ToastType = 'success', more?: { label: string; text: string }, go?: FlashGo): { flash: Flash } {
  return { flash: { text, type, ...(more ? { more } : {}), ...(go ? { go } : {}) } };
}

function flashOf(state: unknown): Flash | null {
  if (typeof state !== 'object' || state === null) return null;
  const f = (state as { flash?: unknown }).flash;
  if (typeof f !== 'object' || f === null) return null;
  const { text, type, more, go } = f as Partial<Flash>;
  if (typeof text !== 'string' || !(type === 'success' || type === 'info' || type === 'danger')) return null;
  const okMore = !!more && typeof more.label === 'string' && typeof more.text === 'string';
  // 앱 안 경로만 — 이동 상태는 앱이 싣지만 밖으로 나가는 주소는 받지 않는다(F-645)
  const to = !!go && typeof go.label === 'string' && typeof go.to === 'string' ? appPath(go.to) : null;
  return { text, type, ...(okMore ? { more: { label: more!.label, text: more!.text } } : {}), ...(to !== null ? { go: { label: go!.label, to } } : {}) };
}

/**
 * 같은 출처 앱 경로로 파싱한 주소 — 아니면 null(F-645 · 목업 app.js 3929는 앱 화면 주소 꼴만 단추로).
 * 원문에 공백이 있으면 버리고, 나머지는 돌아갈 주소 검사(session/returnTo safeReturnTo — F-652)를 그대로 쓴다:
 * 정규화 · 디코딩한 뒤의 경로도 다시 검사해 프로토콜 상대(인코딩한 ‘//’ · 점 경로) · 역슬래시(인코딩 포함) · 제어 문자 · 다른 출처를 버린다.
 */
export function appPath(to: string): string | null {
  if (/\s/.test(to)) return null;
  return safeReturnTo(to);
}

/** 이동 상태의 flash를 한 번 띄운다 — 셸의 ToastProvider 안에 하나 */
export function FlashFromNav() {
  const show = useContext(ShowContext);
  const { dismiss } = useContext(ListContext);
  const loc = useLocation();
  const nav = useNavigate();
  const done = useRef<string | null>(null);
  // 띄운 flash 토스트(+ 그 안 [외 n건 보기]로 연 전체 목록 토스트 — F-617)와 도착한 경로 — 경로가 바뀌면 모두 닫는다
  const shown = useRef<{ ids: number[]; path: string } | null>(null);
  useEffect(() => {
    const s = shown.current;
    if (s && s.path !== loc.pathname) {
      shown.current = null;
      s.ids.forEach(dismiss);
    }
  }, [loc.pathname, dismiss]);
  useEffect(() => {
    const f = flashOf(loc.state);
    if (!f || done.current === loc.key) return;
    done.current = loc.key;
    const { more, go } = f;
    const mine: { ids: number[]; path: string } = { ids: [], path: loc.pathname };
    // 전체 목록 토스트도 이 도착 화면 것 — 연 뒤 화면을 떠나면 함께 닫는다(이미 떠났으면 기록할 곳이 없다)
    const openMore = (text: string) => {
      const id = show(text, 'info', undefined, { sticky: true });
      if (shown.current === mine) mine.ids.push(id);
    };
    mine.ids.push(
      more
        ? show(f.text, f.type, [{ label: more.label, fn: () => openMore(more.text) }], { sticky: true })
        : go
          ? show(f.text, f.type, [{ label: go.label, fn: () => void nav(go.to) }], { hold: true })
          : show(f.text, f.type),
    );
    shown.current = mine;
    const { flash: _flash, ...rest } = loc.state as { flash: unknown } & Record<string, unknown>;
    void nav(loc.pathname + loc.search + loc.hash, { replace: true, state: Object.keys(rest).length ? rest : null });
  }, [loc, nav, show]);
  return null;
}

function ToastView({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const ms = item.hold ? HOLD_MS : AUTO_MS;
  const left = useRef(ms);
  const at = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const auto = item.type !== 'danger' && !item.sticky;
  // 포인터 · 초점이 올라 있는지 따로 센다 — 둘 다 벗어났을 때만 타이머 하나를 다시 건다(F-653)
  const hover = useRef(false);
  const focus = useRef(false);
  const sync = () => {
    if (!auto) return;
    const held = hover.current || focus.current;
    if (held && timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      left.current -= Date.now() - at.current;
    } else if (!held && !timer.current) {
      at.current = Date.now();
      timer.current = setTimeout(onClose, Math.max(left.current, 1500));
    }
  };
  const on = (r: { current: boolean }, v: boolean) => () => {
    r.current = v;
    sync();
  };
  useEffect(() => {
    if (!auto) return;
    at.current = Date.now();
    timer.current = setTimeout(onClose, ms);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [auto, onClose, ms]);
  const m = MARK[item.type];
  return (
    <div className="toast" role={item.type === 'danger' ? 'alert' : 'status'} onMouseEnter={on(hover, true)} onMouseLeave={on(hover, false)} onFocus={on(focus, true)} onBlur={on(focus, false)}>
      <span className="toast-mark" style={{ color: m.color }}>
        <Icon name={m.icon} />
      </span>
      <div className="tx">{item.text}</div>
      {item.actions?.map((a) => (
        <button
          key={a.label}
          type="button"
          className="btn sm"
          onClick={() => {
            if (!a.stay) onClose();
            a.fn();
          }}
        >
          {a.label}
        </button>
      ))}
      {(!auto || item.hold) && (
        <button type="button" className="tclose" aria-label="닫기" onClick={onClose}>
          ×
        </button>
      )}
    </div>
  );
}

/** 토스트 자리 — 셸의 #app 안(목업 #toasts) */
export function Toasts() {
  const { items, dismiss } = useContext(ListContext);
  return (
    <div className="toasts" id="toasts">
      {items.map((t) => (
        <ToastItemView key={t.id} item={t} dismiss={dismiss} />
      ))}
    </div>
  );
}

function ToastItemView({ item, dismiss }: { item: ToastItem; dismiss: (id: number) => void }) {
  const close = useCallback(() => dismiss(item.id), [dismiss, item.id]);
  return <ToastView item={item} onClose={close} />;
}
