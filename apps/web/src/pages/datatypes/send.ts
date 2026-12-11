/**
 * 데이터 타입 화면의 쓰기 한 번 — 보내기 시작부터 본문 · 멱등 키 · rev를 고정하고, 결과를 모르면(통신 · 5xx · 처리 중) 그대로 들고 있다가 다시 보낸다.
 * 고정한 것(Pins)은 화면이 들고 있어 창을 닫았다 열어도 이어진다. 계정이 바뀌면(D-056) 화면이 다시 만들어지며 함께 버려지고, 늦게 온 응답은 버린다.
 */
import { useEffect, useRef, useState } from 'react';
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
export type Pins = Map<string, Sent>;

export type Outcome<T> =
  | { k: 'ok'; data: T }
  /** 이미 알렸거나(세션 · 계정) 다른 사람 화면의 응답 — 할 일 없음 */
  | { k: 'gone' }
  /** rev 충돌 — 다시 읽기를 마쳤다 */
  | { k: 'stale' }
  | { k: 'conflict'; reason: string | null; text: string }
  | { k: 'fail' };

/** 타입이 바뀐 뒤 — 타입 · 시스템 매핑 · 사전(도메인 이름)을 다시 읽는다. 다 읽을 때까지 기다린다 */
export async function refreshTypes(qc: QueryClient): Promise<void> {
  await Promise.all([TYPES_KEY, [...CATALOG_KEY, 'type-map'], ['dict']].map((queryKey) => qc.invalidateQueries({ queryKey })));
}

export const STALE = '그사이 다른 사람이 먼저 바꿨습니다 — 입력한 값은 그대로 두었습니다. 지금 값을 확인하고 다시 하세요';
export const STALE_RESENT = '다시 보내는 사이 값이 바뀌었습니다 — 앞 요청이 이미 반영됐을 수 있습니다. 지금 값을 확인하세요';

/** head = 실패 알림의 머리(‘저장하지 않았습니다’) */
export function useSend<T>(pins: Pins, id: string, head: string) {
  const qc = useQueryClient();
  const toast = useToast();
  const exit = useAuthExit();
  const [sent, setSent] = useState<Sent | null>(() => pins.get(id) ?? null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  /** 보낸 창이 아직 열려 있나 — 닫힌 뒤 온 응답은 다른 항목의 화면을 바꾸지 않는다 */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const send = async (make: () => { body: unknown; rev: number }, call: (s: Sent) => Promise<ApiResult<T>>): Promise<Outcome<T>> => {
    if (running.current) return { k: 'gone' };
    running.current = true;
    const again = pins.get(id);
    const one: Sent = again ?? { ...make(), key: newIdemKey() };
    pins.set(id, one);
    setSent(one);
    setBusy(true);
    const epoch = identityEpochNow();
    const moved = () => epoch !== identityEpochNow();
    try {
      const r = await call(one);
      if (moved()) return { k: 'gone' };
      if (idemOutcome(r) === 'done') {
        if (pins.get(id) === one) pins.delete(id);
        setSent(null);
      }
      if (r.ok) {
        void refreshTypes(qc);
        return { k: 'ok', data: r.data };
      }
      if (exit(r) || actorRefused(r)) return { k: 'gone' };
      if (idemInProgress(r)) {
        toast('앞 요청을 처리하는 중입니다 — 잠시 뒤 다시 누르면 결과를 받습니다', 'info');
        return { k: 'fail' };
      }
      if (r.status === 409) {
        await refreshTypes(qc);
        if (moved()) return { k: 'gone' };
        if (r.error.code !== 'CONFLICT_STALE_REVISION') return { k: 'conflict', reason: reasonOf(r.error), text: conflictText(r.error) };
        toast(again ? STALE_RESENT : STALE, 'danger');
        return { k: 'stale' };
      }
      const why = r.status === 400 ? reasonOf(r.error) : null;
      const unclear = idemOutcome(r) === 'unclear';
      if (why) toast(`${head} — ${why}`, 'danger');
      else if (r.status === 403) toast(r.error.message, 'danger');
      else toast(failText(new ListError(r.status, r.error), unclear ? '결과를 확인하지 못했습니다 — 다시 누르면 같은 내용으로 다시 보냅니다' : head), 'danger');
      return { k: 'fail' };
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { send, busy, sent, locked: busy || !!sent, mounted };
}
