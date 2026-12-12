/**
 * 이동 가로채기(T-P2-406r 할 일 3 — BH-model-503 · 504 · 저장 규칙 3 · 목업 model.html leaveTo 2220 ~ 2222 · leaveAsk 2228 ~ 2238 · beforeunload 2239).
 * - 서버에 저장되지 않은 편집(보낸 수 > 0 또는 미확인)이 있을 때 앱 안의 모든 이동(링크 · 트리 Enter · 왼쪽 칸 · 영역 메뉴 · 전체 검색 · 뒤로)은 라우터 useBlocker 하나로 막는다.
 *   브라우저 보관 성공 → 묻지 않고 이동 + 다음 화면 토스트(flashState — 503 문구). 보관도 실패 → 이동하지 않고 확인 창 ‘저장 안 된 편집을 두고 이동’.
 * - 탭 닫기 · 새로 고침 = beforeunload — 보관을 먼저 시도하고 브라우저 기본 확인.
 * - 세션 종료 이동(로그아웃 · 만료 — sessionExit 표지)은 막지 않는다. 같은 문서(경로 · 영역)를 벗어나는 이동은 경로가 같아도(/model?area=a1 → a2) · 뒤로 가기도 가로챈다(TP2406r-01).
 * - 보관 전에 대기 중 입력(속성 입력 칸 등)을 먼저 확정하고, 쓰는 동안 생긴 편집까지 사본에 든 뒤에만 이동한다(TP2406r-02).
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useBlocker, useNavigate, type Location } from 'react-router';
import { isSessionExitNav } from '../../../session/sessionExit';
import { flashState } from '../../../shell/Toast';
import type { ApiClient } from '@neodb/api-client';
import type { ModelSession } from '../collabPort';
import { serverPending, type Keeper } from './keep';

const SCREENS: Record<string, string> = {
  '/model': '모델',
  '/ddl': 'DDL',
  '/outputs': '산출물',
  '/standardize': '표준 맞추기',
  '/term-wizard': '용어 자동분석',
  '/': '홈',
  '/home': '홈',
  '/mypage': '마이페이지',
  '/approvals': '결재함',
  '/dictionary': '표준 사전',
  '/system': '시스템 홈',
};
/** 이동할 화면 · 영역 이름(목업 destName 2225) */
export function destName(l: Pick<Location, 'pathname' | 'search'>, areaName: (id: string) => string | undefined): string {
  const s = SCREENS[l.pathname] ?? '다른 화면';
  const a = new URLSearchParams(l.search).get('area');
  const n = a ? areaName(a) : undefined;
  return n ? `${s} · ${n}` : s;
}
/** 503 다음 화면 토스트 */
export const keptFlash = (n: number, place: string) => `서버에 저장되지 않은 편집 ${n}건을 이 브라우저에 보관했습니다 — 보관 위치: 마이페이지 › 복구 사본(${place})`;
/** 503 토스트 단추 [복구 사본 보기] → 마이페이지 › 복구 사본(목업 model.html 381 recLink · 2222 · 02-flows 424) */
export const keptGo = { label: '복구 사본 보기', to: '/mypage#recovery' };

type Loc = Pick<Location, 'pathname' | 'search'>;
/**
 * 문서 식별자 — 모델 화면이면 영역(버전은 영역의 지금 작업 버전), 아니면 경로.
 * 시스템 전체 ERD(?sys=1)는 영역을 함께 실어도(트리 링크 — 지금 시스템을 고르려고) 그 영역의 편집 문서가 아니다(BH-model-503 · S-19 ④)
 */
const docOf = (l: Loc) => {
  if (l.pathname !== '/model') return l.pathname;
  const q = new URLSearchParams(l.search);
  return q.get('sys') === '1' ? 'model:sys' : `model:${q.get('area') ?? ''}`;
};
/** 이 이동을 가로채야 하나 — 서버 미저장 편집이 있고, 이 문서를 벗어나고, 세션 종료 이동이 아닐 때 */
export function leaveBlocks(pending: boolean, a: { currentLocation: Loc; nextLocation: Loc & { state?: unknown }; historyAction: string }): boolean {
  return pending && docOf(a.currentLocation) !== docOf(a.nextLocation) && !isSessionExitNav(a.nextLocation.state, a.historyAction);
}

export interface LeaveGuardProps {
  session: ModelSession;
  keeper: Keeper | null;
  /** ‘<영역> · v<버전>’ */
  place: string;
  areaName(id: string): string | undefined;
  /** 보관 전에 대기 중 입력을 확정(ModelPage beforeClose) */
  beforeLeave?(): void;
  /** 아직 문서에 들어가지 않은 대기 입력이 있나(TP2406r-R1-01 — 이것만 있어도 가로챈다) */
  pendingInput?(): boolean;
  /** [버리고 이동] — 감사 한 번(F-642 · 목업 model.html 2267 pushAudit). 이동을 막지 않는다 */
  onDiscard?(x: { unsaved: number; keepWhy: string }): void;
}

/** 이동 가로채기 — 확인 창(필요할 때만)을 그린다 */
export function LeaveGuard({ session, keeper, place, areaName, beforeLeave, pendingInput, onDiscard }: LeaveGuardProps) {
  const nav = useNavigate();
  const leaving = useRef(false);
  const blocker = useBlocker((args) => !leaving.current && !!keeper && leaveBlocks(serverPending(session.getState()) || !!pendingInput?.(), args));
  const [ask, setAsk] = useState<{ to: Location; n: number; why: string } | null>(null);
  const busy = useRef(false);

  const go = (to: Location, n: number | null) => {
    leaving.current = true;
    const st = to.state && typeof to.state === 'object' ? (to.state as Record<string, unknown>) : {};
    nav({ pathname: to.pathname, search: to.search, hash: to.hash }, { state: n ? { ...st, ...flashState(keptFlash(n, place), 'info', undefined, keptGo) } : to.state });
  };
  const attempt = async (to: Location): Promise<boolean> => {
    beforeLeave?.();
    const s = session.getState();
    // 대기 입력을 확정했더니 서버가 바로 확인했으면(미저장 없음) 보관할 것 없이 이동
    if (!serverPending(s)) {
      go(to, null);
      return true;
    }
    const n = await keeper!.flush(s.save.why ?? '이동 전 보관');
    if (n === null) return false;
    go(to, n ? Math.max(s.unsaved, 1) : null);
    return true;
  };
  useEffect(() => {
    if (blocker.state !== 'blocked' || busy.current) return;
    busy.current = true;
    const to = blocker.location;
    blocker.reset();
    void attempt(to).then((ok) => {
      busy.current = false;
      if (!ok) {
        const s = session.getState();
        setAsk({ to, n: Math.max(s.unsaved, 1), why: s.save.why ?? '서버 미저장' });
      }
    });
  }, [blocker.state]);

  // 탭 닫기 · 새로 고침 — 보관을 먼저 시도하고 브라우저 기본 확인(2239)
  useEffect(() => {
    const f = (ev: BeforeUnloadEvent) => {
      if (leaving.current || !serverPending(session.getState())) return;
      void keeper?.flush('탭 닫기 전 보관');
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [session, keeper]);

  if (!ask) return null;
  return (
    <LeaveAsk
      dest={destName(ask.to, areaName)}
      n={ask.n}
      why={ask.why}
      onStay={() => setAsk(null)}
      onGo={() => {
        setAsk(null);
        onDiscard?.({ unsaved: ask.n, keepWhy: ask.why });
        go(ask.to, null);
      }}
      onRetry={async () => {
        session.retry();
        const ok = !serverPending(session.getState()) ? (go(ask.to, null), true) : await attempt(ask.to);
        if (ok) setAsk(null);
        return ok;
      }}
    />
  );
}

/** 확인 창 — 초점은 창 안에서만 돌고 Esc = 머무르기, 닫히면 연 요소로 초점(U-02 · U-15) */
export function LeaveAsk(p: { dest: string; n: number; why: string; onStay(): void; onGo(): void; onRetry(): Promise<boolean> }) {
  const box = useRef<HTMLDivElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    stay.current?.focus();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') return p.onStay();
    if (e.key === 'Tab') {
      const L = [...(box.current?.querySelectorAll('button') ?? [])];
      const i = L.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      L[(i + (e.shiftKey ? L.length - 1 : 1) + L.length) % L.length]?.focus();
    }
  };
  return (
    <div className="overlay open" role="alertdialog" aria-modal="true" aria-labelledby="lv-t" aria-describedby="lv-d" onKeyDown={onKey} ref={box}>
      <div className="modal">
        <div className="m-head">
          <h3 id="lv-t">저장 안 된 편집을 두고 이동</h3>
        </div>
        <div className="m-body">
          <p id="lv-d">
            <b>{p.dest}</b>(으)로 가려고 합니다. 서버에 저장하지 못했고 이 브라우저에도 보관하지 못했습니다({p.why}). 지금 떠나면 이 화면의 편집 <b>{p.n}건</b>이 사라집니다.
          </p>
          <div className="caption muted">[다시 시도]로 서버 저장 · 브라우저 보관을 다시 해 보거나, 머물러서 편집을 지키세요.</div>
          <div className="caption u-danger u-mt-4" id="lv-msg" role="status" aria-live="polite">
            {msg}
          </div>
        </div>
        <div className="m-foot">
          <button type="button" className="btn danger" id="lv-go" onClick={p.onGo}>
            버리고 이동
          </button>
          <span className="grow" />
          <button
            type="button"
            className="btn"
            id="lv-retry"
            onClick={() =>
              void p.onRetry().then((ok) => {
                if (!ok) {
                  setMsg('다시 해 봤지만 서버 저장도 브라우저 보관도 되지 않았습니다');
                  stay.current?.focus();
                }
              })
            }
          >
            다시 시도
          </button>
          <button type="button" className="btn primary" id="lv-stay" ref={stay} onClick={p.onStay}>
            머무르기
          </button>
        </div>
      </div>
    </div>
  );
}

/** 클라이언트 사건 감사 본문(T-P3-004 ClientAuditEvent — 감사 글 act · target · why는 서버가 clientAuditRow로 만든다) */
export interface DiscardLeaveEvent {
  areaId: string;
  ver: number;
  /** 버린 편집 건수(0이면 서버가 1건으로 적는다) */
  unsaved: number;
  /** 서버 저장 · 브라우저 보관을 못 한 이유(200자까지) */
  keepWhy: string;
}
type Requester = Pick<ApiClient, 'request'>;
/**
 * [버리고 이동] 감사(F-642 · BH-model-504) — POST /api/v1/audit/client-events(model.discard_leave) 한 번. 실패(권한 · 횟수 제한 · 통신)해도 이동은 막지 않는다.
 * 생성 타입(operations.gen)은 005와 함께 들어오므로 그전까지는 계약 경로로 직접 부른다(행위자 헤더는 앱 API가 붙인다)
 */
export function postDiscardLeave(api: Requester, x: DiscardLeaveEvent): Promise<boolean> {
  const keepWhy = x.keepWhy.trim().slice(0, 200);
  const body = { event: 'model.discard_leave', areaId: x.areaId, ver: x.ver, unsaved: Math.max(0, Math.trunc(x.unsaved) || 0), keepWhy };
  return api.request('POST', '/api/v1/audit/client-events', { body }).then(
    (r) => r.ok,
    () => false,
  );
}
