/**
 * 데이터 타입 화면의 쓰기 한 번 — 보내기 시작부터 본문 · 멱등 키 · rev를 고정하고, 결과를 모르면(통신 · 5xx · 처리 중) 그대로 들고 있다가 다시 보낸다.
 * 고정한 것 · 보내는 중인지(Pins)는 화면이 작업별로 들고 있다 — 보내는 중에 창을 닫았다 열어도 같은 작업이면 새로 보내지 않고, 결과는 그때 열려 있는 창이 받는다.
 * Pins는 앱 · 계정마다 하나(pinsFor — 다른 화면에 갔다 와도 잇는다, F-1185). 계정이 바뀌면(D-056) 새 Pins로 버려지고, 늦게 온 응답은 버린다.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ApiResult } from '@neodb/api-client';
import { idemInProgress, idemOutcome, newIdemKey } from '../../lib/idempotency';
import { actorRefused } from '../../session/actor';
import { identityEpochNow } from '../../session/sessionIdentity';
import { useToast } from '../../shell/Toast';
import { ListError, failText } from '../dictionary/fail';
import { useAuthExit } from '../dictionary/publication';
import { CATALOG_KEY } from '../system/useCatalog';
import { TYPES_KEY } from './port';
import { conflictText, reasonOf } from './typeRules';

export interface Sent {
  body: unknown;
  key: string;
  rev: number;
}
interface Op {
  sent: Sent | null;
  busy: boolean;
}
const IDLE: Op = { sent: null, busy: false };

/** 결과가 확정된 것만 — 세션이 끝났거나 계정이 바뀐 응답은 알리지 않는다 */
export type Outcome<T> =
  | { k: 'ok'; data: T }
  /** rev 충돌 — 다시 읽기를 마쳤다 */
  | { k: 'stale' }
  | { k: 'conflict'; reason: string | null; text: string };
/** live = 이 작업의 창이 열려 있다(닫힌 뒤 온 응답은 알림만) · sent = 보낸 것 */
type Done<T> = (o: Outcome<T>, live: boolean, sent: Sent) => void;

/** 작업별 진행 상태 — 화면 하나가 하나를 든다 */
export class Pins {
  private ops = new Map<string, Op>();
  private subs = new Set<() => void>();
  private open = new Map<string, { current: Done<never> }>();
  get = (id: string): Op => this.ops.get(id) ?? IDLE;
  set(id: string, op: Op): void {
    if (op.sent || op.busy) this.ops.set(id, op);
    else this.ops.delete(id);
    for (const f of this.subs) f();
  }
  /** 들고 있던 것을 버린다 — 보내는 중이면 그대로 */
  drop(id: string): void {
    if (!this.get(id).busy) this.set(id, IDLE);
  }
  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  /** 지금 열려 있는 창의 결과 처리 */
  opened(id: string): { current: Done<never> } | undefined {
    return this.open.get(id);
  }
  mount(id: string, h: { current: Done<never> }): () => void {
    this.open.set(id, h);
    return () => {
      if (this.open.get(id) === h) this.open.delete(id);
    };
  }
}

/**
 * 화면이 쓸 Pins — 앱(QueryClient) · 계정 정체(epoch)마다 하나(F-1185). 보내는 중에 다른 화면에 갔다 와도 같은 Pins를 받아
 * 진행 상태 · 고정한 본문을 잇는다. 계정이 바뀌면(D-056) 새 Pins — 앞 계정의 것은 버린다
 */
const shared = new WeakMap<QueryClient, { epoch: number; pins: Pins }>();
export function pinsFor(qc: QueryClient, epoch: number): Pins {
  const cur = shared.get(qc);
  if (cur && cur.epoch === epoch) return cur.pins;
  const pins = new Pins();
  shared.set(qc, { epoch, pins });
  return pins;
}

/** 타입이 바뀐 뒤 —타입 · 시스템 매핑 · 사전(도메인 이름)을 다시 읽는다. 다 읽을 때까지 기다린다 */
export async function refreshTypes(qc: QueryClient): Promise<void> {
  await Promise.all([TYPES_KEY, [...CATALOG_KEY, 'type-map'], ['dict']].map((queryKey) => qc.invalidateQueries({ queryKey })));
}

export const STALE = '그사이 다른 사람이 먼저 바꿨습니다 — 입력한 값은 그대로 두었습니다. 지금 값을 확인하고 다시 하세요';
export const STALE_RESENT = '다시 보내는 사이 값이 바뀌었습니다 — 앞 요청이 이미 반영됐을 수 있습니다. 지금 값을 확인하세요';

/** head = 실패 알림의 머리(‘저장하지 않았습니다’) */
export function useSend<T>(pins: Pins, id: string, head: string, onDone: Done<T>) {
  const qc = useQueryClient();
  const toast = useToast();
  const exit = useAuthExit();
  const { sent, busy } = useSyncExternalStore(pins.subscribe, () => pins.get(id));
  const done = useRef(onDone);
  /** 이 창이 아직 열려 있나 */
  const mounted = useRef(true);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    mounted.current = true;
    const off = pins.mount(id, done);
    return () => {
      mounted.current = false;
      off();
    };
  }, [pins, id]);

  const send = async (make: () => { body: unknown; rev: number }, call: (s: Sent) => Promise<ApiResult<T> | null>): Promise<void> => {
    const prev = pins.get(id);
    if (prev.busy) return;
    const again = !!prev.sent;
    const one: Sent = prev.sent ?? { ...make(), key: newIdemKey() };
    pins.set(id, { sent: one, busy: true });
    const epoch = identityEpochNow();
    const moved = () => epoch !== identityEpochNow();
    let settled = false;
    let out: Outcome<T> | null = null;
    try {
      const r = await call(one);
      if (r === null) {
        settled = true; // 전송 전 중단 — 재시도할 본문도 버린다
        return;
      }
      if (moved()) return;
      settled = idemOutcome(r) === 'done';
      if (r.ok) {
        void refreshTypes(qc);
        out = { k: 'ok', data: r.data };
      } else if (exit(r) || actorRefused(r)) return;
      else if (idemInProgress(r)) toast('앞 요청을 처리하는 중입니다 — 잠시 뒤 다시 누르면 결과를 받습니다', 'info');
      else if (r.status === 409) {
        await refreshTypes(qc);
        if (moved()) return;
        if (r.error.code !== 'CONFLICT_STALE_REVISION') out = { k: 'conflict', reason: reasonOf(r.error), text: conflictText(r.error) };
        else {
          toast(again ? STALE_RESENT : STALE, 'danger');
          out = { k: 'stale' };
        }
      } else {
        const why = r.status === 400 ? reasonOf(r.error) : null;
        const unclear = idemOutcome(r) === 'unclear';
        if (why) toast(`${head} — ${why}`, 'danger');
        else if (r.status === 403) toast(r.error.message, 'danger');
        else toast(failText(new ListError(r.status, r.error), unclear ? '결과를 확인하지 못했습니다 — 다시 누르면 같은 내용으로 다시 보냅니다' : head), 'danger');
      }
    } finally {
      pins.set(id, { sent: settled ? null : one, busy: false });
    }
    if (!out) return;
    const h = pins.opened(id) as { current: Done<T> } | undefined;
    (h ?? done).current(out, !!h, one);
  };
  return { send, busy, sent, locked: busy || !!sent, mounted };
}
