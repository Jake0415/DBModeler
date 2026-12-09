// /model 화면 대신 603 부품만 꽂아 그리는 도우미 — 꽂는 자리 계약(types.ts)을 고정 값(fixture host)으로 채운다(406이 꽂기 전, D-042 ③).
// 오른쪽 패널 자리는 이 도우미가 갖고(ctl.panel), 주소의 ?snap= · ?area=를 host에 넣는다(다른 영역 주소로 바뀌는 것을 볼 수 있게).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { createApiClient, type Me } from '@neodb/api-client';
import { AppProviders } from '../src/App';
import { MeContext } from '../src/context';
import { ToastProvider, Toasts } from '../src/shell/Toast';
import { ME_QUERY_KEY, applyIdentity } from '../src/session/sessionIdentity';
import { CheckPanel } from '../src/pages/model-confirm/CheckPanel';
import { ConfirmButton, ConfirmMoreItems } from '../src/pages/model-confirm/ConfirmButton';
import { ConfirmPanel } from '../src/pages/model-confirm/ConfirmPanel';
import { SnapBadge, SnapBanner } from '../src/pages/model-confirm/SnapBanner';
import { useConfirmCtl } from '../src/pages/model-confirm/useConfirmCtl';
import type { ModelCheckPort } from '../src/pages/model-confirm/modelCheckPort';
import type { ConfirmPanelName, ModelConfirmHost } from '../src/pages/model-confirm/types';
import type { Responder } from './render';
import { AREA, AREA2 } from './modelVersionsServer';

export const hostOf = (o: Partial<ModelConfirmHost> = {}): ModelConfirmHost => ({
  areaId: AREA,
  systemCode: 'ERP',
  systemName: '통합ERP',
  areaName: '인사관리',
  ver: 4,
  entityCount: 3,
  save: { serverSeq: 128, unsaved: null, localCopies: 0, syncPending: 0, offline: false },
  snap: null,
  onFocus: () => {},
  onOpenPanel: () => {},
  flowbandPrimary: false,
  ...o,
});

/**
 * 시험용 손잡이 — 띄운 뒤 host 값 · 계정을 바꾼다(신청 흐름 도중 미저장 편집 · 잠금 · 권한 · 계정이 바뀌는 경우 — TPG6F02-R2-03 · R3-01). 제품 진입점은 쓰지 않는다.
 * setMe = /auth/me 응답이 온 것과 같은 순서(SessionGate · useMe — D-056): 제품 판정(applyIdentity)으로 직전 나와 견줘 정체가 다르면 정체 epoch가 오르고, 그다음 화면의 나가 바뀐다.
 * 같은 정체(새 객체)면 epoch는 그대로다. 캐시 비우기만 이 화면 캐시가 아닌 임시 캐시에 한다 — 판정 · 연결 문서 응답 순서를 시험이 쥐고 있어서(다시 읽기가 끼어들지 않게).
 */
export interface ConfirmLive {
  setHost(patch: Partial<ModelConfirmHost>): void;
  setMe(me: Me): void;
}

function Stage(p: { me: Me; host: ModelConfirmHost; check?: ModelCheckPort; path: string; live?: Partial<ConfirmLive>; extra?: ReactNode }) {
  const [me, setMe] = useState(p.me);
  const [patch, setPatch] = useState<Partial<ModelConfirmHost>>({});
  const { live } = p;
  const cur = useRef(p.me);
  useEffect(() => {
    if (!live) return;
    live.setHost = (x) => setPatch((v) => ({ ...v, ...x }));
    live.setMe = (next) => {
      const scratch = new QueryClient();
      scratch.setQueryData(ME_QUERY_KEY, cur.current);
      applyIdentity(scratch, next);
      cur.current = next;
      setMe(next);
    };
  }, [live]);
  return (
    <MeContext.Provider value={me}>
      <ToastProvider>
        <MemoryRouter initialEntries={[p.path]}>
          <Host host={{ ...p.host, ...patch }} {...(p.check ? { check: p.check } : {})} />
          <Toasts />
          {p.extra}
        </MemoryRouter>
      </ToastProvider>
    </MeContext.Provider>
  );
}

function Host(p: { host: ModelConfirmHost; check?: ModelCheckPort }) {
  const loc = useLocation();
  const nav = useNavigate();
  const sp = new URLSearchParams(loc.search);
  const [, setPanel] = useState<ConfirmPanelName>(null);
  // 시험용: 서버 저장 순번 올리기(#bump-seq — 판정하는 사이 저장된 경우)
  const [bump, setBump] = useState(0);
  const host: ModelConfirmHost = {
    ...p.host,
    areaId: sp.get('area') ?? p.host.areaId,
    save: { ...p.host.save, serverSeq: p.host.save.serverSeq + bump },
    snap: sp.has('snap') ? (sp.get('snap') ?? '') : p.host.snap,
    onOpenPanel: (n) => {
      setPanel(n);
      p.host.onOpenPanel(n);
    },
  };
  const ctl = useConfirmCtl(host, p.check ? { check: p.check } : {});
  return (
    <>
      <output data-testid="location">{loc.pathname + loc.search}</output>
      <button type="button" id="go-area" onClick={() => void nav(`/model?area=${AREA2}`)}>
        다른 영역
      </button>
      <button type="button" id="go-home" onClick={() => void nav(`/model?area=${AREA}`)}>
        원래 영역
      </button>
      <button type="button" id="bump-seq" onClick={() => setBump((n) => n + 1)}>
        저장 순번 올리기
      </button>
      <button type="button" id="open-confirm" onClick={() => ctl.open('confirm')}>
        확정 신청 패널 열기
      </button>
      <span className="badge mono" id="ver">
        <SnapBadge ctl={ctl} fallback="v4 작업 중" />
      </span>
      <div className="head">
        <ConfirmButton ctl={ctl} />
        <button type="button" id="open-check" onClick={() => ctl.open('check')}>
          모델 검증 열기
        </button>
      </div>
      <div role="menu" id="moremenu">
        <ConfirmMoreItems ctl={ctl} />
      </div>
      <SnapBanner ctl={ctl} />
      {ctl.panel === 'check' && <CheckPanel ctl={ctl} />}
      {ctl.panel === 'confirm' && <ConfirmPanel ctl={ctl} />}
    </>
  );
}

export function renderConfirm(me: Me, responder: Responder, o: { host?: Partial<ModelConfirmHost>; path?: string; check?: ModelCheckPort; today?: string; live?: Partial<ConfirmLive>; extra?: ReactNode } = {}) {
  const api = createApiClient({
    // 진짜 fetch처럼 abort 신호를 존중한다 — abort되면 응답을 기다리지 않고 AbortError로 끝난다(R2-01)
    fetch: async (u, init = {}) => {
      const sig = init.signal;
      const aborted = () => new DOMException('The operation was aborted.', 'AbortError');
      if (sig?.aborted) throw aborted();
      const pending = Promise.resolve(responder(String(u), init));
      const r = sig
        ? await new Promise<Awaited<typeof pending>>((resolve, reject) => {
            sig.addEventListener('abort', () => reject(aborted()), { once: true });
            pending.then(resolve, reject);
          })
        : await pending;
      return r instanceof Response ? r : new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    },
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <AppProviders api={api} queryClient={qc} today={() => o.today ?? '2026-12-08'}>
      <Stage me={me} host={hostOf(o.host)} path={o.path ?? `/model?area=${AREA}`} {...(o.check ? { check: o.check } : {})} {...(o.live ? { live: o.live } : {})} {...(o.extra ? { extra: o.extra } : {})} />
    </AppProviders>,
  );
}
