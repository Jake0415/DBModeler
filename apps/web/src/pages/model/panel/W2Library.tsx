/**
 * 공통 엔터티 라이브러리(T-P5-406 · RP-R03 · BH-model-548 ~ 552 · 562) — 목업 model.html libState · libRow · w2Wire lib-reg · openLib(1337 ~ 1361) · 2802 · 2804, 33-w2-mockup §2 · §3-2 · §3-5.
 * - 목록 = 서버 modelListEntityLibrary(원본 영역 최신 확정본 등록 · 확정 대기 · 해제 대기 · 사용처 — rules entityLibrary). 등록 · 해제 = modelRegisterLibraryEntity ·
 *   modelUnregisterLibraryEntity(서버가 원본 영역 model.edit · 사용처(409 LIBRARY_IN_USE)를 다시 검사하고 공동 편집 문서 lib 칸을 쓴다 — 403 묶음).
 * - [참조로 가져오기] = 기존 참조 가져오기(ctx.g.importRef — 원본 최신 확정본 사본), [원본 v<n>로 갱신] = 기존 참조 갱신(refs.refreshRef).
 * - 권한(R-17): 편집 역할 없음(access hidden — 보관 영역 포함) = 등록 · 가져오기 · 갱신 버튼 없음, 지금 막힘(access dim) = 흐리게 + 이유(누르면 이유 — 탭은 토스트, 창은 창 아래).
 * - 창 공통(BH-model-562): shell Dialog(Esc · 포커스 가둠) — 닫으면 연 요소로, 연 요소가 사라졌으면(더 보기 메뉴 항목 · 토스트 단추) [더 보기]로.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { libraryInUseText, type LibraryEntry } from '@neodb/domain';
import type { EntitySnap } from '@neodb/model-doc';
import { useApi } from '../../../context';
import { failureSentence } from '../../../session/failure';
import { Dialog } from '../../../shell/Dialog';
import type { ModelCtx } from '../registry';
import { refreshRef } from '../refs/refs';
import { LIB_EMPTY, libAction, libRegToast, libRowOf, libStale, libStaleToast, libState, libTitle, libUnregBlock, libUnregToast } from './w2More';

/* ---------- 창 열기(더 보기 · [사용처] · 토스트 [라이브러리 열기]) ---------- */
type LibAsk = { focus: string | null; n: number } | null;
let ask: LibAsk = null;
const subs = new Set<() => void>();
export function openLibrary(focus: string | null = null): void {
  ask = { focus, n: (ask?.n ?? 0) + 1 };
  subs.forEach((f) => f());
}
const closeLibrary = () => {
  ask = null;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** [더 보기] 단추 — 연 요소가 사라졌을 때 돌아갈 곳(33 §3-5) */
export const moreBtn = (): HTMLElement | null => document.querySelector<HTMLElement>('#content .actions button[aria-label="더 보기"]');
/** 아직 화면에 있는 요소인가(목업 w2Dlg shown) */
export const shown = (x: Element | null): x is HTMLElement => !!x && x !== document.body && x.isConnected && (x as HTMLElement).offsetParent !== null && x.getAttribute('aria-hidden') !== 'true';

export const libKey = (code: string) => ['entity-library', code] as const;
export function useLibrary(code: string) {
  const api = useApi();
  return useQuery({
    queryKey: libKey(code),
    staleTime: 10_000,
    retry: false,
    queryFn: async (): Promise<LibraryEntry[]> => {
      const r = await api.call('modelListEntityLibrary', { path: { code } });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.items as LibraryEntry[];
    },
  });
}

/** 지금 막힌 이유(역할은 있음) — 없으면 null */
const blockedOf = (ctx: ModelCtx): string | null => (ctx.access.state === 'dim' ? ctx.access.reason : null);

/** 엔터티 탭 라이브러리 줄(BH-model-548 · 549) — 참조 엔터티에는 없음 */
export function LibraryRow({ ctx, e }: { ctx: ModelCtx; e: EntitySnap }) {
  const api = useApi();
  const qc = useQueryClient();
  const lib = useLibrary(ctx.system.code);
  const [busy, setBusy] = useState(false);
  if (e.ref) return null;
  const row = libRowOf(lib.data, ctx.area.id, e.id);
  const st = libState(e, row);
  const why = blockedOf(ctx);
  const noRole = ctx.access.state === 'hidden';
  const refetch = () => void qc.invalidateQueries({ queryKey: libKey(ctx.system.code) });
  /** on = 등록(true) · 해제(false). undo = 실행 취소로 부른 것(다시 실행 취소를 붙이지 않음) */
  const write = async (on: boolean, undo = false): Promise<void> => {
    if (!ctx.actions.guard()) return;
    setBusy(true);
    const path = { areaId: ctx.area.id, entityId: e.id };
    const r = on ? await api.call('modelRegisterLibraryEntity', { path }).catch(() => undefined) : await api.call('modelUnregisterLibraryEntity', { path }).catch(() => undefined);
    setBusy(false);
    refetch();
    if (!r?.ok) {
      const count = r && !r.ok && r.error.code === 'LIBRARY_IN_USE' ? Number((r.error.detail as { count?: number } | undefined)?.count ?? 0) : 0;
      if (count) return ctx.actions.toast(libraryInUseText(count), 'danger');
      return ctx.actions.toast(failureSentence(on ? '공통 엔터티로 등록하지 않았습니다' : '등록을 해제하지 않았습니다', r && !r.ok ? r.error : undefined), 'danger');
    }
    const text = on ? libRegToast(e.name) : libUnregToast(e.name);
    if (undo) return ctx.actions.toast(text, on ? 'success' : 'info');
    ctx.actions.toastActs(text, on ? 'success' : 'info', [{ label: '실행 취소', fn: () => void write(!on, true) }]);
  };
  const onReg = () => {
    if (why) return ctx.actions.toast(why, 'info');
    if (busy) return;
    if (e.lib) {
      const block = libUnregBlock(row);
      if (block) return ctx.actions.toast(block, 'danger');
      return void write(false);
    }
    void write(true);
  };
  return (
    <div className="flex u-gap-8 u-mt-8 u-wrap">
      <span className="caption muted grow" id="lib-st">
        공통 엔터티 라이브러리: <b>{st.head}</b>
        {st.badge && (
          <>
            {' '}
            <span className="badge b-warning">확정 대기</span>
          </>
        )}
        {st.rest}
      </span>
      {!noRole && (
        <button type="button" className={`btn sm${why ? ' disabled' : ''}`} id="lib-reg" aria-disabled={why ? true : undefined} title={why ?? undefined} onClick={onReg}>
          {e.lib ? '등록 해제' : '공통 엔터티로 등록'}
        </button>
      )}
      <button type="button" className="btn sm ghost" id="lib-use" onClick={() => openLibrary(e.id)}>
        사용처
      </button>
    </div>
  );
}

/** 라이브러리 창(BH-model-550 · 551 · 562) */
export function LibraryDialog({ ctx, focus, onClose }: { ctx: ModelCtx; focus: string | null; onClose(): void }) {
  const api = useApi();
  const uid = useId();
  const lib = useLibrary(ctx.system.code);
  const [msg, setMsg] = useState('');
  const L = lib.data ?? [];
  const why = blockedOf(ctx);
  const noRole = ctx.access.state === 'hidden';
  const here = ctx.area.id;
  const hl = useRef<HTMLTableRowElement>(null);
  // 연 요소(열 때 포커스가 있던 곳) — 닫힐 때 사라졌으면(메뉴 항목 · 토스트 단추) [더 보기]로(33 §3-5)
  const opener = useRef(document.activeElement as HTMLElement | null);
  // 효과는 아무것도 돌려주지 않는다(브라우저에 따라 scrollIntoView가 Promise를 돌려줌 — React 정리 함수로 오인)
  useEffect(() => {
    void hl.current?.scrollIntoView?.({ block: 'nearest' });
  }, [lib.data]);
  // 열 때마다 서버 목록을 다시 읽는다(사용처 · 갱신 필요는 다른 영역 작업본에서 바뀐다)
  const qc = useQueryClient();
  const reread = () => void qc.invalidateQueries({ queryKey: libKey(ctx.system.code) });
  useEffect(() => {
    reread();
  }, []);
  const dimProps = (w: string | null) => (w ? { 'aria-disabled': true as const, title: w } : {});
  const act = (o: LibraryEntry) => {
    const a = libAction(o, here, ctx.items.entities, why, noRole);
    switch (a.k) {
      case 'own':
        return (
          <>
            <span className="caption muted">이 영역의 원본</span>
            {a.pending && (
              <>
                {' '}
                <span className="badge b-warning" title="작업본에서 등록했습니다 — 원본 영역이 확정되면 참조로 가져올 수 있습니다">
                  확정 대기
                </span>
              </>
            )}
          </>
        );
      case 'pending':
        return (
          <span className="badge b-warning" title="작업본에서 등록했습니다 — 원본 영역이 확정되면 참조로 가져올 수 있습니다">
            확정 대기
          </span>
        );
      case 'cannot':
        return <span className="caption muted">새로 가져올 수 없음</span>;
      case 'using':
        return <span className="badge">참조 중</span>;
      case 'none':
        return null;
      case 'refresh':
        return (
          <button
            type="button"
            className={`btn sm${a.why ? ' disabled' : ''}`}
            data-libup={a.eid}
            {...dimProps(a.why)}
            onClick={() => {
              if (a.why) return setMsg(a.why);
              if (!ctx.actions.guard()) return;
              onClose();
              void refreshRef({ api, doc: ctx.doc, eid: a.eid, me: ctx.me.id, src: o.areaName, toast: ctx.actions.toast, guard: ctx.actions.guard }).then(reread);
            }}
          >
            원본 v{a.to}로 갱신
          </button>
        );
      case 'import':
        return (
          <button
            type="button"
            className={`btn sm${a.why ? ' disabled' : ''}`}
            data-libadd={`${o.areaId}|${o.entityId}`}
            {...dimProps(a.why)}
            onClick={() => {
              if (a.why) return setMsg(a.why);
              onClose();
              void ctx.g.importRef(o.areaId, o.entityId).then(reread);
            }}
          >
            참조로 가져오기
          </button>
        );
    }
  };
  const tid = `libd-t${uid}`;
  return (
    <div id="mo-libd">
      <Dialog
        labelledBy={tid}
        width={1100}
        onClose={onClose}
        back={() => (shown(opener.current) ? opener.current : moreBtn())}
        head={<h3 id={tid}>{libTitle(L.length)}</h3>}
        foot={
          <button type="button" className="btn" onClick={onClose}>
            닫기
          </button>
        }
      >
        <div className="caption muted u-mb-8">
          원본 영역의 최신 확정본에 등록된 공통 엔터티와 다른 영역이 참조 중인 엔터티입니다(작업본에서 등록한 것은 ‘확정 대기’ — 원본이 확정되면 가져올 수 있습니다). 참조는 원본의 <b>최신 확정본</b>을 따르고, 원본이 새로 확정되면 사용처 영역의 담당 모델러에게 알림(공통 엔터티 변경)이 갑니다.
        </div>
        {lib.isError ? (
          <div className="caption u-danger" role="alert">
            공통 엔터티 라이브러리를 불러오지 못했습니다
          </div>
        ) : L.length ? (
          <table className="tbl" id="libd-tbl">
            <thead>
              <tr>
                <th>엔터티</th>
                <th>원본 영역</th>
                <th>원본 확정본</th>
                <th>사용처</th>
                <th>변경 알림</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {L.map((o) => {
                const on = o.entityId === focus && o.areaId === here;
                return (
                  <tr key={`${o.areaId}|${o.entityId}`} className={on ? 'hl' : undefined} ref={on ? hl : undefined} data-lib={`${o.areaId}|${o.entityId}`}>
                    <td>
                      <b>{o.name}</b> <span className="mono faint">{o.phys}</span>
                      {o.unreg && (
                        <>
                          {' '}
                          <span className="badge" title="원본 작업본에서 등록을 해제했습니다 — 확정되면 라이브러리에서 빠집니다">
                            해제 대기
                          </span>
                        </>
                      )}
                      {!o.reg && !o.pending && o.base > 0 && (
                        <>
                          {' '}
                          <span className="badge" title="원본 최신 확정본에서 등록이 해제됐습니다 — 이미 참조 중인 곳만 남아 있고 새로 가져올 수 없습니다">
                            등록 해제됨
                          </span>
                        </>
                      )}
                    </td>
                    <td>{o.areaName}</td>
                    {/* D-173 · F-1689: 공통 행도 원본 영역 · 확정 판(vN) — 목업 model.html 라이브러리 표(T-P5-409) */}
                    <td>{o.base ? `v${o.base}` : <span className="faint">없음</span>}</td>
                    <td className="caption">
                      {o.uses.length ? (
                        o.uses.map((u, i) => (
                          <div key={`${u.areaId}-${i}`}>
                            {u.areaName}
                            <span className="mono"> v{u.ver}</span>
                            {u.stale && (
                              <>
                                {' '}
                                <span className="badge b-warning">갱신 필요</span>
                              </>
                            )}
                          </div>
                        ))
                      ) : (
                        <span className="faint">없음</span>
                      )}
                    </td>
                    <td>{o.stale ? <span className="badge b-warning">알림 {o.stale}곳</span> : <span className="faint">—</span>}</td>
                    <td>{act(o)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : lib.isSuccess ? (
          <div className="caption muted u-tc u-p-32" id="libd-empty">
            {LIB_EMPTY}
          </div>
        ) : null}
        <div className="caption u-mt-8" id="libd-msg" role="status" aria-live="polite">
          {msg}
        </div>
      </Dialog>
    </div>
  );
}

/** 창 자리 + 모델 화면을 열 때 원본 새 확정본 토스트(BH-model-552 — 편집 역할 · 작업 버전에서 한 번) */
export function LibraryHost({ ctx }: { ctx: ModelCtx }) {
  const cur = useSyncExternalStore(subscribe, () => ask);
  const noRole = ctx.access.state === 'hidden';
  const lib = useLibrary(ctx.system.code);
  const told = useRef(false);
  const staleNames = libStale(lib.data, ctx.items.entities).map((x) => x.name);
  const key = staleNames.join('\u0000');
  useEffect(() => {
    // 문서가 다 열리기 전(참조가 아직 없음)에는 기다린다 — 갱신할 참조가 처음 보일 때 한 번
    if (told.current || noRole || !lib.data || ctx.area.version.state !== 'edit' || !key) return;
    told.current = true;
    ctx.actions.toastActs(libStaleToast(key.split('\u0000')), 'info', [{ label: '라이브러리 열기', fn: () => openLibrary() }]);
  }, [lib.data, noRole, key, ctx.actions, ctx.area.version.state]);
  useEffect(() => () => closeLibrary(), []);
  if (!cur) return null;
  return createPortal(<LibraryDialog key={cur.n} ctx={ctx} focus={cur.focus} onClose={closeLibrary} />, document.body);
}
