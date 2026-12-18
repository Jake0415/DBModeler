/**
 * 물리 기준 상태(T-P3-015a) — 문서 pm 해시를 따라가며 본문을 읽고, 논리 변경 대기 목록 · [물리에 반영] · 실행 취소를 준다.
 * 편집할 수 있는 사람이 기준 없는 작업 버전을 열면 지금 저장본을 기준으로 삼고(canStartBasis), 물리 · 통합에서 한 내 편집은 저장 뒤 기준을 함께 옮긴다(autoTake).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import type * as Y from 'yjs';
import type { ApiClient } from '@neodb/api-client';
import { entitiesMap, metaMap, physBasisOf, relationsMap, type LiveItems } from '@neodb/model-doc';
import type { SyncDiffItem } from '@neodb/rules';
import type { ToastAction, ToastType } from '../../../shell/Toast';
import { identityEpochNow } from '../../../session/sessionIdentity';
import { isMine, type SessionState } from '../collabPort';
import type { Layout } from '../canvas/toFlow';
import { adoptSeq, autoTake, canStartBasis, loadPhysBasis, reflectPhys, savedPhysBasis, syncListOf, type PhysBase, type Take } from './physSync';

export interface PhysSync {
  base: PhysBase | null;
  list: readonly SyncDiffItem[];
  /** 지금 반영할 수 없는 이유 — 없으면 null */
  why: string | null;
  /** 내 물리 편집을 기준에 옮기는 중 — 그동안 물리 보기는 지금 값 그대로 */
  taking: boolean;
  /** 이 화면이 부른 반영의 저장 순번(앞 저장 바로 다음일 때만) — 없으면 0 */
  seq: number;
  apply(): void;
  /** 처음 기준을 잡는 중이라 쓰기를 보류해야 하나(부르는 순간 값 — TP6R06-03) */
  holding(): boolean;
  /** 같은 보류의 상태 값 — 바뀌면 화면이 다시 그려진다(풀린 뒤 막혔던 정리가 다시 돈다 · TP6G6B5-RR1-01) */
  held: boolean;
  /** 처음 기준 요청의 기한이 지났을 때만 다시 불러올 수 있다 */
  retryStart: (() => void) | null;
}
/** 처음 기준을 잡는 동안 편집하려 할 때 */
export const SYNC_HOLD = '물리 기준을 잡는 중입니다 — 잠시 뒤 다시 하세요';
export const SYNC_CANT = '지금은 이 영역을 편집할 수 없습니다';
export const SYNC_WAIT = '서버에 저장되지 않은 편집이 있습니다 — 저장이 확인된 뒤 반영하세요';
const NONE: readonly SyncDiffItem[] = [];
/** 물리 편집이 이어질 때 기다리는 시간 */
const TAKE_MS = 600;
/** 처음 기준 요청의 기한 — 넘으면 요청만 취소하고 편집 보류는 유지한다(D-183). 시험에서 줄일 수 있게 객체로 둔다 */
export const physStart = { ms: 10_000 };
/** 저장된 기준을 읽는 사이 화면이 닫혔거나 계정이 바뀜 */
const GONE = Symbol('gone');

export interface PhysSyncInput {
  api: ApiClient;
  doc: Y.Doc;
  items: LiveItems;
  state: SessionState;
  areaId: string;
  ver: number;
  layout: Layout;
  /** 공동 편집 작업본을 그리는 화면인가(사본 · 속도 측정 · 예시는 아님) */
  on: boolean;
  editable: boolean;
  /** 이 버전의 작성 상태 — 기록 없음 null */
  work: string | null;
  guard(): boolean;
  closed(): boolean;
  toast(text: string, type: ToastType, acts?: ToastAction[]): void;
  /** 반영한 뒤(초점 옮기기 등) */
  onApplied?(): void;
}

export function usePhysSync(p: PhysSyncInput): PhysSync {
  const { doc } = p;
  const sub = useCallback(
    (fn: () => void) => {
      const m = metaMap(doc);
      m.observe(fn);
      return () => m.unobserve(fn);
    },
    [doc],
  );
  const get = () => physBasisOf(doc)?.hash ?? null;
  const hash = useSyncExternalStore(sub, get, get);
  const q = useQuery({
    queryKey: ['model-phys-basis', p.areaId, p.ver, hash],
    queryFn: ({ signal }) => loadPhysBasis(p.api, p.areaId, p.ver, hash!, signal),
    enabled: p.on && !!hash,
    staleTime: Infinity,
    retry: 2,
    retryDelay: 500,
  });
  const base = p.on && hash ? (q.data ?? null) : null;
  const list = useMemo(() => (base ? syncListOf(p.items, base) : NONE), [p.items, base]);
  const waiting = p.state.unsaved > 0 || (p.state.pending ?? 0) > 0 || p.state.save.kind === 'run';
  const online = p.state.conn === 'online';

  const live = useRef({ p, hash, base, list, waiting });
  live.current = { p, hash, base, list, waiting };
  const [seq, setSeq] = useState(0);
  const seqNow = useRef(0);
  /** 내가 확인한 저장 순번 — 저장 ACK · 내 반영 응답 가운데 큰 것 */
  const known = () => Math.max(live.current.p.state.ackSeq ?? 0, seqNow.current);
  const busy = useRef(false);
  /**
   * 반영 호출 하나 — 화면이 닫혔거나 계정이 바뀌었으면 결과를 쓰지 않는다.
   * limit(ms)을 주면 그 기한에 요청을 취소하고 null — 기한 뒤에 온 응답은 버린다(순번 · 기준에 섞지 않음 · TP6R06-RR1-03)
   */
  const run = async (expect: string | null, undoTo?: string | null, limit?: number) => {
    if (busy.current) return null;
    busy.current = true;
    const ep = identityEpochNow();
    const { p: x } = live.current;
    const ac = limit ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const call = reflectPhys(x.api, x.areaId, x.ver, expect, undoTo, ac?.signal).catch(() => ({ ok: false as const, text: null }));
      const late = ac && new Promise<null>((done) => (timer = setTimeout(() => (ac.abort(), done(null)), limit)));
      const r = late ? await Promise.race([call, late]) : await call;
      if (!r || identityEpochNow() !== ep || x.closed()) return null;
      const mine = adoptSeq(r, known());
      if (mine !== null) setSeq((seqNow.current = mine));
      return r;
    } finally {
      clearTimeout(timer);
      busy.current = false;
    }
  };

  // 처음 기준(목업 2764) — 자동 요청은 이 화면에서 한 번
  const started = useRef(false);
  /**
   * 처음 기준을 잡는 중 — 그동안 편집(쓰기)을 막는다(TP6R06-03 · 목업 2924 · 02-flows §5.6.1). 서버는 RPC를 실행하는 순간의 저장본으로 기준을 만들므로,
   * 응답 전에 한 논리 편집이 먼저 저장되면 그 변경이 기준에 섞여 대기로 잡히지 않는다 — 기준이 확정될 때까지 쓰기를 보류해 연 때 저장본이 기준이 되게 한다.
   */
  const starting = useRef(false);
  /**
   * 보류를 상태로도 둔다 — 풀릴 때 이 훅을 쓰는 화면이 다시 그려져 보류에 막혔던 정리(승인 후보 → 조합 가능 · useModelCands)가
   * 다음 렌더를 기다리지 않고 바로 돈다(TP6G6B5-RR1-01). 값을 바로 읽는 곳은 여전히 starting(같은 커밋 안에서도 맞는 값).
   */
  const [held, setHeld] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const release = () => {
    starting.current = false;
    setHeld(false);
    setTimedOut(false);
  };
  /**
   * 이 버전에 이미 저장된 기준(TP6G6R1-01) — 기준 없음 null · 기한 안에 못 읽음(오류 · 기한 초과) undefined ·
   * 그사이 화면이 닫혔거나 계정이 바뀌면 GONE(TP6G6R1-RR1-02)
   */
  const savedNow = async (): Promise<Awaited<ReturnType<typeof savedPhysBasis>> | typeof GONE> => {
    busy.current = true;
    const ep = identityEpochNow();
    const { p: x } = live.current;
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<undefined>((done) => (timer = setTimeout(() => (ac.abort(), done(undefined)), physStart.ms)));
      const h = await Promise.race([savedPhysBasis(x.api, x.areaId, x.ver, ac.signal), late]);
      return identityEpochNow() !== ep || x.closed() ? GONE : h;
    } finally {
      clearTimeout(timer);
      busy.current = false;
    }
  };
  const startBasis = async (retry: boolean) => {
    const { p: x } = live.current;
    if (busy.current || x.closed() || !x.on || !x.editable) return;
    starting.current = true;
    setHeld(true);
    setTimedOut(false);
    // 기한을 넘긴 첫 요청을 서버가 끝냈을 수 있다 — 이미 저장된 기준이 있으면 새 요청(expectHash null → 409) 없이 확인한다(TP6G6R1-01)
    if (retry) {
      const saved = await savedNow();
      if (!starting.current) return; // 그사이 문서로 기준이 도착해 이미 풀림
      // 화면이 닫혔으면 재시도를 끝낸다 — 닫힌 화면에서 새 기준을 저장하지 않는다(TP6G6R1-RR1-02)
      if (saved === GONE && live.current.p.closed()) return void (starting.current = false);
      // 계정이 바뀜 · 조회 오류 · 기한 초과 — 기준 없음이 확인되지 않았으니 새 요청 없이 보류와 [다시 불러오기]를 유지한다(D-183 결정 3)
      if (saved === GONE || saved === undefined) return setTimedOut(true);
      if (saved) {
        // 저장된 기준이 지금 문서와 같을 때만 푼다(대기 0 — autoTake와 같은 규칙). 다르면(다른 탭의 편집 뒤 기준) 문서가 그 변경과 pm을 받을 때 푼다(TP6G6R1-RR1-01)
        if (saved.model && !syncListOf(live.current.p.items, saved.model).length) return release();
        return setTimedOut(true);
      }
      // 기준 없음(null)이 확인됨 — 같은 화면에서 지금도 편집할 수 있을 때만 새 요청
      const { p: y } = live.current;
      if (!y.on || !y.editable) return setTimedOut(true);
    }
    const result = await run(null, undefined, physStart.ms);
    if (!starting.current) return;
    // 기한을 넘긴 첫 요청은 서버가 아직 처리 중일 수 있어 재시도는 성공해야만 보류를 푼다(TP6R06-RR2-03 · TP6R06-RR3-01).
    if (result && (!retry || result.ok)) release();
    else if (!x.closed()) setTimedOut(true);
  };
  // 기준이 공동 편집 문서로 도착하면(늦게 끝난 처음 요청 · 동료의 반영) 기준이 생긴 것이다 — 다시 열지 않아도 보류를 푼다(TP6G6R1-01)
  useEffect(() => {
    if (hash && starting.current) release();
  }, [hash]);
  // 판정은 문서를 받은 직후 한 번뿐 — 빈 영역에 그리는 도중 첫 저장을 기준으로 삼으면 그 뒤에 그린 것이 곧바로 ‘대기’가 된다
  const opened = p.on && p.editable && online && !waiting;
  useEffect(() => {
    if (!opened || started.current) return;
    started.current = true;
    const { p: x, hash: h } = live.current;
    if (!canStartBasis({ editable: x.editable, work: x.work, hash: h, ents: x.items.entities.filter((e) => !e.ref).length, online: true, waiting: false })) return;
    void startBasis(false);
  }, [opened]);

  // 물리 · 통합에서 한 내 편집 — 기준도 함께(목업 686)
  const [take, setTake] = useState<Take>(autoTake.start);
  useEffect(() => {
    const f = (tx: Y.Transaction) => {
      const ch = tx.changedParentTypes as Map<unknown, unknown>;
      if (!ch.has(entitiesMap(doc)) && !ch.has(relationsMap(doc))) return;
      const l = live.current;
      if (!l.p.on || !l.p.editable || !l.hash) return;
      // 기준을 아직 못 읽었으면 대기가 있는지 모른다 — 있는 것으로 본다(TP315A-01)
      const pending = l.base ? l.list.length : 1;
      setTake((t) => {
        const n = autoTake.edit(t, { local: isMine(tx.origin), layout: l.p.layout, pending });
        return n.take === t.take ? t : n;
      });
    };
    doc.on('afterTransaction', f);
    return () => doc.off('afterTransaction', f);
  }, [doc]);
  useEffect(() => {
    if (!take.take || waiting || !online) return;
    const t = setTimeout(() => {
      const l = live.current;
      if (l.waiting) return; // 저장이 끝나면 다시
      const server = l.p.state.appliedSeq ?? null;
      if (server === null || server < known()) return; // 내 저장의 순번 알림을 기다린다
      // 서버 순번이 앞서면 동료의 저장이 섞였다 — 함께 반영하지 않고 대기로 남긴다(TP315A-01)
      if (!l.base || !l.list.length || !l.p.editable || server !== known()) return setTake(autoTake.start());
      void run(l.hash).finally(() => setTake(autoTake.start()));
    }, TAKE_MS);
    return () => clearTimeout(t);
  }, [take, waiting, online, list, p.state.appliedSeq]);

  const apply = async () => {
    const l = live.current;
    const n = l.list.length;
    if (!n) return l.p.toast('물리에 반영할 논리 변경이 없습니다', 'info');
    if (!l.p.guard()) return;
    if (l.waiting) return l.p.toast(SYNC_WAIT, 'info');
    const prev = l.hash;
    const r = await run(prev);
    if (!r) return;
    if (!r.ok) return void (r.text && l.p.toast(r.text, 'danger'));
    const now = r.hash;
    const undo = async () => {
      if (!live.current.p.guard()) return;
      const u = await run(now, prev);
      if (u && !u.ok && u.text) live.current.p.toast(u.text, 'danger');
    };
    l.p.toast(`논리 변경 ${n}건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다`, 'success', [{ label: '실행 취소', fn: () => void undo() }]);
    l.p.onApplied?.();
  };
  const retryStart = timedOut && p.on && p.editable ? () => void startBasis(true) : null;
  return { base, list, why: p.editable ? null : SYNC_CANT, taking: take.take, seq, apply: () => void apply(), holding: () => starting.current, held, retryStart };
}
