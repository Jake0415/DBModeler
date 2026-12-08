/**
 * 복구 띠 · 보관본 비교(T-P2-406r 할 일 4 · 5 — BH-model-505 · 506 · 507 · 511 · 524 · Q-S2 · Q-S3 · 목업 #ban-rec 108 · drawRecover 2271 ~ 2275 · recDrop 2278 · recApplyAll 2284 · recCompare 2304 ~).
 * - 열 때(첫 동기화 뒤) 먼저 만료 정리(purge — 확정 · 30일), 그 뒤 이 사용자 · 이 영역의 보관본(이 탭이 지금 쓰는 키 제외)을 띠로.
 *   ?rkey= 로 고른 사본이 먼저, 그다음 같은 버전, 그다음 가장 최근. 지금 서버본과 비교해 남은 행이 0이면 조용히 지운다(옮길 것 없음).
 * - [적용]은 state ok(서버본이 base 그대로) · 편집 가능일 때만 — 양쪽 다 바뀜 · 대상 없음이 있으면 창을 연다. changed면 [적용] 없이 비교 먼저(Q-S3 — 자동 덮어쓰기 금지), locked면 비교만.
 * - 띠 · 토스트의 숫자 = 비교 창의 행 수(524).
 * - ?recover=1 = 띠에 초점 · 잠긴 사본이면 비교 창 바로(507).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { liveItems, type LiveItems } from '@neodb/model-doc';
import type { Area } from '@neodb/api-client';
import type { ToastAction, ToastType } from '../../../shell/Toast';
import { LOCAL, type ModelSession, type SessionState } from '../collabPort';
import { applyRows, compareRows, pickRows, type Row } from './compare';
import { CompareDialog } from './CompareDialog';
import { confirmedServer, serverPending } from './keep';
import { recoverState, type RecoverCopy, type RecoverStateName, type RecoverStore } from './store';

export const fmtAt = (t: number | string): string => {
  const d = new Date(typeof t === 'string' ? Date.parse(t) : t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 서버 저장 확인을 잠깐 기다린다 — 확인되면 true, 막히거나 시간이 지나면 false */
export function waitSaved(session: ModelSession, ms = 4000): Promise<boolean> {
  const done = (s: SessionState) => (s.unsaved === 0 && (s.pending ?? 0) === 0 ? true : s.save.kind === 'err' || s.save.kind === 'kept' ? false : null);
  const now = done(session.getState());
  if (now !== null) return Promise.resolve(now);
  return new Promise((res) => {
    const t = setTimeout(() => {
      off();
      res(false);
    }, ms);
    const off = session.subscribe((s) => {
      const d = done(s);
      if (d === null) return;
      clearTimeout(t);
      off();
      res(d);
    });
  });
}

interface Found {
  c: RecoverCopy;
  rows: Row[];
  state: RecoverStateName;
  more: number;
}

export interface RecoverBandProps {
  session: ModelSession;
  state: SessionState;
  store: RecoverStore;
  /** 이 탭이 지금 쓰는 키(띠에서 뺀다) */
  ownKey: string | null;
  me: string;
  area: Area;
  /** 지금 편집할 수 있나(역할 · 담당 · 잠김 · 포트) */
  editable: boolean;
  /** 실행 순간 다시 판정(ModelPage guard) — 막히면 이유를 알리고 false */
  canRun(): boolean;
  focus: boolean;
  rkey: string | null;
  toast(text: string, type: ToastType, acts?: ToastAction[]): void;
  onView(): void;
  /** 이 영역 보관본 수(머리 ‘ · 보관본 있음’ · 603 localCopies) */
  onCount?(n: number): void;
}

/** 복구 띠(#ban-rec) · 비교 창 — 띠는 모델 화면의 띠 목록에, 창은 화면 끝에 그린다 */
export function useRecoverBand(p: RecoverBandProps): { band: ReactNode; dialog: ReactNode; count: number } {
  const [found, setFound] = useState<Found | null>(null);
  const [count, setCount] = useState(0);
  const [cmp, setCmp] = useState(false);
  /** 창에 보인 행(실행 직전 대조의 기준 — TP2406r-06) · 창 다시 그리기 번호 · 창 안내 */
  const [shown, setShown] = useState<Row[]>([]);
  const [dlg, setDlg] = useState(0);
  const [note, setNote] = useState('');
  /** 창을 다시 그릴 때 이어 갈 선택(null = 기본 선택) */
  const [picked, setPicked] = useState<string[] | null>(null);
  const [tick, setTick] = useState(0);
  const ready = p.state.conn === 'online';
  const purged = useRef(false);
  const focused = useRef(false);
  const band = useRef<HTMLDivElement>(null);
  const server = (): LiveItems => liveItems(p.session.doc);
  const versionOf = (c: RecoverCopy) => (c.area === p.area.id ? { ver: p.area.version.ver, state: p.area.version.state, baseVer: p.area.version.baseVer } : null);

  useEffect(() => {
    if (!ready) return;
    let stop = false;
    void (async () => {
      if (!purged.current) {
        purged.current = true;
        await p.store.purge(p.me, p.area.id, versionOf);
      }
      const now = Date.now();
      const L = (await p.store.list(p.me, p.area.id)).filter((c) => c.key !== p.ownKey && recoverState(c, { now, version: versionOf(c) }) !== 'expired');
      const live: Found[] = [];
      for (const c of L) {
        // 사본을 지우는 판정은 저장이 확인된 서버본으로(TP2406r-03) — 미확인 편집이 남아 있으면 지우지 않는다
        const sure = confirmedServer(p.session);
        const rows = compareRows(c.base, c.copy, sure);
        if (!rows.length) {
          // 서버에 이미 다 있음 — 옮길 것 없음. 단 사본 버전 = 지금 서버본 버전일 때만 지운다(TP2406r-R1-02 — 다른 버전 사본은 우연히 같아도 보존)
          if (c.ver === p.area.version.ver && !serverPending(p.session.getState())) await p.store.del(p.me, c.key);
          continue;
        }
        live.push({ c, rows, state: recoverState(c, { now, version: versionOf(c), server: sure }), more: 0 });
      }
      if (stop) return;
      setCount(live.length);
      p.onCount?.(live.length);
      const pick = live.find((x) => x.c.key === p.rkey) ?? live.find((x) => x.c.ver === p.area.version.ver) ?? live[0] ?? null;
      setFound(pick ? { ...pick, more: live.length - 1 } : null);
    })();
    return () => {
      stop = true;
    };
  }, [ready, tick]);

  // ?recover=1 — 띠에 초점, 잠긴 사본이면 비교 창 바로(507)
  useEffect(() => {
    if (!found || !p.focus || focused.current) return;
    focused.current = true;
    band.current?.scrollIntoView?.({ block: 'nearest' });
    const b = band.current?.querySelector<HTMLButtonElement>(applyOk(found) ? '#rec-apply' : '#rec-cmp');
    b?.focus();
    if (found.state === 'locked') openCmp(found.c);
  }, [found]);

  const applyOk = (f: Found) => p.editable && f.state === 'ok';
  /** 비교 창 열기 — 지금 서버본과 다시 비교한 행으로 */
  function openCmp(x: RecoverCopy, msg = '', keep: string[] | null = null) {
    setShown(compareRows(x.base, x.copy, server()));
    setNote(msg);
    setPicked(keep);
    setDlg((d) => d + 1);
    setCmp(true);
  }
  if (!found) return { band: null, dialog: null, count };
  const { c, rows, state, more } = found;
  const sameVer = c.ver === p.area.version.ver;
  const tail =
    state === 'locked' || !sameVer
      ? `v${c.ver}은 결재 중이거나 잠겨 적용할 수 없습니다 — 지금 버전(v${p.area.version.ver})과 비교해 항목별로 옮길 수 있습니다`
      : state === 'changed'
        ? '그 사이 서버본이 바뀌어 바로 적용하지 않습니다 — [비교]에서 항목을 골라 적용하세요'
        : p.editable
          ? '[적용]하면 그 편집으로 이어집니다'
          : '지금은 이 영역을 편집할 수 없어 비교만 할 수 있습니다';

  /** 고른 행 옮기기 — 갱신 1회 · 서버 저장 확인 뒤 보관본 정리(남은 행은 그대로) */
  const apply = async (keys: string[], lone: string[] = [], seen: Row[] = shown): Promise<string | null> => {
    if (!p.canRun()) return null;
    const cur = compareRows(c.base, c.copy, server());
    // 실행 직전 대조(TP2406r-06) — 창에 보인 뒤 서버에서 바뀐(새로 충돌한) 고른 행은 선택을 풀고 다시 확인받는다
    const was = new Map(seen.map((r) => [r.key, r]));
    const now = new Map(cur.map((r) => [r.key, r]));
    // 삭제 영향에 든 관계 id 집합도 대조한다(TP2406r-R1-04 — 이미 충돌 표시가 붙은 엔터티에 관계가 더 붙은 경우)
    const moved = keys.filter((k) => {
      const a = was.get(k), b = now.get(k);
      return !a || !b || a.now !== b.now || a.both !== b.both || a.dead !== b.dead || a.guardIds.join(',') !== b.guardIds.join(',');
    });
    if (moved.length) {
      // 사용자의 기존 선택은 그대로 두고 바뀐 행만 푼다(TP2406r-R1-03) — 안내의 n = 종속 규칙까지 반영해 실제로 풀린 수
      const left = pickRows(cur, keys.filter((k) => !moved.includes(k)), { lone }).keys;
      const released = keys.filter((k) => !left.includes(k)).length;
      openCmp(c, `그사이 서버에서 바뀐 항목 ${released}개의 선택을 풀었습니다 — 다시 확인한 뒤 누르세요`, left);
      return null;
    }
    const r = applyRows(p.session.doc, cur, keys, { by: p.me, origin: LOCAL, lone });
    if (!r.done.length) return '옮길 수 있는 항목이 없습니다 — 대상이 없어졌거나 함께 골라야 하는 항목이 빠졌습니다';
    const saved = await waitSaved(p.session);
    setCmp(false);
    if (!saved) {
      p.toast(`보관본에서 ${r.done.length}개 항목을 옮겼지만 아직 서버에 저장하지 못했습니다 — 보관본은 그대로 둡니다`, 'danger');
      setTick((n) => n + 1);
      return null;
    }
    const left = compareRows(c.base, c.copy, confirmedServer(p.session)).length;
    const res = await p.store.rebase(p.me, c.key, left);
    p.toast(
      `보관본에서 ${r.done.length}개 항목을 옮겨 서버에 저장했습니다${res > 0 ? ` — 남은 ${res}개 항목은 보관본에 그대로 있습니다` : res < 0 ? ' — 보관본은 지우지 못했습니다(브라우저 저장소 확인)' : ' — 보관본은 지웠습니다'}`,
      res < 0 ? 'danger' : 'success',
    );
    setTick((n) => n + 1);
    return null;
  };
  const applyAll = () => {
    if (!p.canRun()) return;
    const cur = compareRows(c.base, c.copy, server());
    // WR-05 · TP2406r-06: 실행 직전에 다시 대조 — 서버본이 base와 달라졌거나 양쪽 다 바뀜 · 대상 없음이 있으면 바로 덮지 않고 창을 연다
    const st = recoverState(c, { now: Date.now(), version: versionOf(c), server: server() });
    if (st !== 'ok' || cur.some((r) => r.both || r.dead)) return openCmp(c);
    setShown(cur);
    void apply(cur.map((r) => r.key), [], cur);
  };
  const drop = async () => {
    const ok = await p.store.del(p.me, c.key);
    if (!ok) return p.toast('보관본을 지우지 못했습니다 — 브라우저 저장소를 확인하세요', 'danger');
    setFound(null);
    setTick((n) => n + 1);
    p.toast(`브라우저에 보관한 편집(${fmtAt(c.at)} · 바뀐 항목 ${rows.length}개)을 버렸습니다`, 'info', [
      {
        label: '되살리기',
        fn: () => {
          void p.store.save({ user: c.user, area: c.area, areaName: c.areaName, ver: c.ver, why: c.why, base: c.base, copy: c.copy, update: c.update, key: c.key }).then(() => setTick((n) => n + 1));
        },
      },
    ]);
  };

  return {
    count,
    band: (
      <div className="banner warning" id="ban-rec" role="status" style={{ display: 'flex' }} ref={band}>
        <div className="grow" id="ban-rec-t">
          <b>서버에 저장되지 않은 편집이 이 브라우저에 있습니다</b>({fmtAt(c.at)} · 바뀐 항목 {rows.length}개{sameVer ? '' : ` · v${c.ver} 보관본`}
          {c.why ? ` · ${c.why}` : ''}
          {more > 0 ? ` · 보관본 ${more}개 더` : ''}) — {tail}
        </div>
        <button type="button" className="btn sm" id="rec-cmp" onClick={() => openCmp(c)}>
          비교
        </button>
        {applyOk(found) && (
          <button type="button" className="btn sm" id="rec-apply" onClick={applyAll}>
            적용
          </button>
        )}
        <button type="button" className="btn sm ghost" id="rec-del" onClick={() => void drop()}>
          버리기
        </button>
        <button type="button" className="btn sm ghost" id="rec-view" onClick={p.onView}>
          복구 사본 보기
        </button>
      </div>
    ),
    dialog: cmp && (
        <CompareDialog
          title={`보관본 비교 — ${fmtAt(c.at)} · v${c.ver} 보관본 ↔ 지금 서버본 v${p.area.version.ver}`}
          intro={
            <>
              보관본이 바꾼 것만 보입니다(서버에 이미 같은 값은 뺌). <b>양쪽 다 바뀜</b>은 보관 뒤 서버에서도 바뀐 항목이라 기본으로 고르지 않습니다. 고른 값만 옮기고, 고르지 않은 값(위치 · 다른 속성 등)은 그대로 둡니다.
              {p.editable && state !== 'locked' ? '' : <b> 지금은 이 영역을 편집할 수 없어 비교만 합니다.</b>}
            </>
          }
          key={dlg}
          note={note}
          initial={picked}
          rows={shown}
          mode="recover"
          editable={p.editable && state !== 'locked'}
          okLabel="고른 항목 적용"
          emptyText="보관본의 편집이 모두 서버에 있습니다 — 옮길 것이 없습니다."
          onApply={apply}
          onClose={() => setCmp(false)}
        />
    ),
  };
}
