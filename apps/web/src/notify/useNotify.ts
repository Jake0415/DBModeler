/**
 * 알림 자료(T-P3-703) — 안 읽음 수 · 목록 · 읽음. 캐시 키에 사용자 id가 들어 앞 사람 것이 섞이지 않는다(계정 정체가 바뀌면 D-056이 통째로 비움).
 * - 안 읽음 수: SSE(ready · notification · read)와 목록 · 읽음 응답이 넣는다 — 이것만을 위한 조회는 하지 않는다(세션 유휴 시각을 늘리지 않게).
 * - 목록: 패널이 열려 있을 때만 읽는다. 새 알림은 SSE가 준 줄을 그대로 끼워 넣는다.
 */
import { replaceEqualDeep, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import type { ApiClient, ApiError, Notification, NotificationPage } from '@neodb/api-client';
import { NOTIFY_CHIPS, notifyChipKinds, type NotifyChip } from '@neodb/domain';
import { useApi, useMeData } from '../context';
import { gateNow } from './gate';
import { mergeItem } from './rules';

type Pages = InfiniteData<NotificationPage, string | null>;

export class NotifyError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

export const notifyKeys = {
  root: (who: string) => ['notify', who] as const,
  unread: (who: string) => ['notify', who, 'unread'] as const,
  lists: (who: string) => ['notify', who, 'list'] as const,
  list: (who: string, chip: NotifyChip) => ['notify', who, 'list', chip] as const,
  prefs: (who: string) => ['notify', who, 'prefs'] as const,
};

async function fetchPage(api: ApiClient, chip: NotifyChip, cursor: string | null, limit: number, signal?: AbortSignal): Promise<NotificationPage> {
  const r = await api.call('notifyList', { query: { chip, limit, ...(cursor ? { cursor } : {}) }, ...(signal ? { signal } : {}) });
  if (!r.ok) throw new NotifyError(r.status, r.error);
  return r.data;
}

/** 안 읽음 수 — 아직 모르면 null */
export function useUnread(): number | null {
  const me = useMeData();
  const api = useApi();
  const q = useQuery({ queryKey: notifyKeys.unread(me.id), enabled: false, queryFn: async () => (await fetchPage(api, 'all', null, 1)).unread });
  return q.data ?? null;
}

/** 계정이 바뀐(바뀌었을 수 있는) 동안 온 수는 버린다 — 앞서 보낸 요청의 늦은 응답 */
export function setUnread(qc: QueryClient, who: string, n: unknown): void {
  if (gateNow() === 'open' && Number.isSafeInteger(n)) qc.setQueryData(notifyKeys.unread(who), n);
}

/** SSE가 알린 변화의 차례 — 목록을 읽는 사이에 올랐으면 그 응답은 옛 것일 수 있다 */
let streamSeq = 0;
const RELOAD_MAX = 5;
/** 한 번 열린 목록이 옛 답 때문에 다시 읽는 전체 횟수(첫 조회 + 뒤따른 무효화) — SSE가 계속 겹쳐도 여기서 멈춘다(TP6G6B4-04). SSE 줄은 putItem이 따로 넣는다 */
const CHAIN_MAX = 10;
/** 목록(사용자 · 칩)마다 옛 답이 이어지는 동안 쓴 읽기 수 — 새 답(옛 것 아님)이나 새로 만든 목록(패널을 새로 엶)이면 0부터 */
const chains = new Map<string, number>();
const chainKey = (who: string, chip: unknown) => `${who}\n${String(chip)}`;
/** SSE가 준 줄(받은 차례와 함께) — 상한에 닿아 옛 답을 그대로 넣을 때 그 사이 온 줄을 빠뜨리지 않게 */
const recent: Array<{ seq: number; who: string; item: Notification }> = [];
const RECENT_MAX = 100;
/** 조회가 돌려준 쪽 → 그 응답을 물은 때의 차례 — 캐시에 넣을 때 한 번 쓰고 지운다 */
const fetched = new WeakMap<NotificationPage, number>();
/**
 * 조회 결과를 캐시에 넣을 때 — 읽는 사이 SSE로 온 줄을 첫 쪽에 id로 합친다(TP6G6B4-04 · RR1-01).
 * TanStack은 다음 쪽을 요청 시작 때의 쪽들 뒤에 붙이고, 다시 읽기는 쪽을 차례로 읽어 한꺼번에 넣으므로
 * 그 사이 putItem이 넣은 줄이 첫 쪽에서 빠진다 — 첫 쪽 · 다음 쪽 응답 모두 여기서 보정한다.
 * 이번 결과에 든 새 쪽 가운데 가장 이른 차례 뒤에 온 줄만 합친다(setQueryData로 넣는 값은 새 쪽이 없어 그대로).
 */
function withFetched(d: Pages | undefined, old: Pages | undefined, who: string, chip: NotifyChip): Pages | undefined {
  if (!d?.pages?.length) return d;
  let since: number | undefined;
  for (const p of d.pages) {
    const s = fetched.get(p);
    if (s === undefined) continue;
    fetched.delete(p);
    since = since === undefined ? s : Math.min(since, s);
  }
  if (since === undefined) return d;
  const kinds = notifyChipKinds(chip) as readonly string[] | null;
  const missing = new Map<string, Notification>();
  for (const r of recent) if (r.who === who && r.seq > since && (!kinds || kinds.includes(r.item.kind))) missing.set(r.item.id, r.item);

  // 요청 뒤 캐시에서 읽은 줄은 옛 응답이나 SSE로 다시 안 읽음이 되지 않게 한다.
  const read = new Map<string, string>();
  for (const p of old?.pages ?? []) for (const x of p.items) if (x.readAt) read.set(x.id, x.readAt);
  const keepRead = (x: Notification) => {
    const readAt = read.get(x.id);
    return !x.readAt && readAt ? { ...x, readAt } : x;
  };
  // 다음 쪽에 이미 있는 줄도 그 자리에 둔다(TP6G6B4-RR2-01).
  const pages = d.pages.map((p) => {
    for (const x of p.items) missing.delete(x.id);
    return read.size ? { ...p, items: p.items.map(keepRead) } : p;
  });
  const first = pages[0]!;
  let items = first.items;
  for (const x of missing.values()) items = mergeItem(items, keepRead(x));
  if (items !== first.items) pages[0] = { ...first, items };
  return { ...d, pages };
}
/** 옛 답이라 목록을 다시 읽는다(첫 조회의 뒤따름 · 읽는 중 온 SSE) — 상한에 닿은 목록은 다시 읽지 않는다 */
function relist(qc: QueryClient, who: string, chip?: NotifyChip): void {
  void qc.invalidateQueries({
    queryKey: chip ? notifyKeys.list(who, chip) : notifyKeys.lists(who),
    predicate: (q) => (chains.get(chainKey(who, q.queryKey[3])) ?? 0) < CHAIN_MAX,
  });
}

/** SSE(ready · notification · read)가 준 안 읽음 수 */
export function streamUnread(qc: QueryClient, who: string, n: unknown): void {
  streamSeq++;
  setUnread(qc, who, n);
}

/** 안 읽음 수를 서버에서 다시 — SSE 자리를 잃은 탭(TOO_MANY)만 */
export async function reloadUnread(api: ApiClient, qc: QueryClient, who: string): Promise<void> {
  try {
    setUnread(qc, who, (await fetchPage(api, 'all', null, 1)).unread);
  } catch {
    /* 다음에 다시 */
  }
}

export function useNotifyList(chip: NotifyChip) {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  return useInfiniteQuery<NotificationPage, NotifyError, Pages, readonly unknown[], string | null>({
    queryKey: notifyKeys.list(me.id, chip),
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      // 읽는 사이에 SSE 신호가 왔으면 다시 읽는다 — 첫 조회는 무효화해도 다시 시작되지 않는다(TanStack: 자료가 없는 조회는 취소하지 않음)
      const ck = chainKey(me.id, chip);
      // 자료가 없는 목록(패널을 새로 엶)이면 횟수를 처음부터 — 다시 읽기 · 다음 쪽은 세던 수를 잇는다
      if (pageParam === null && qc.getQueryData(notifyKeys.list(me.id, chip)) === undefined) chains.set(ck, 0);
      for (let i = 1; ; i++) {
        const seq = streamSeq;
        // 보내기 전에 센다 — 읽는 중 온 SSE가 이 조회를 취소하고 새로 읽어도 그 읽기까지 상한에 든다
        const used = (chains.get(ck) ?? 0) + 1;
        chains.set(ck, used);
        const p = await fetchPage(api, chip, pageParam, 50, signal);
        const stale = seq !== streamSeq;
        const more = stale && used < CHAIN_MAX && !signal.aborted && gateNow() === 'open';
        if (more && i < RELOAD_MAX) continue;
        if (!stale) chains.set(ck, 0);
        if (pageParam === null && !stale && !signal.aborted) setUnread(qc, me.id, p.unread);
        // F-1121 — 다시 읽기를 다 써도 옛 답이면(안 읽음 수는 SSE 값 그대로) 이 답을 넣은 뒤 한 번 더 읽는다 — 자료가 생긴 조회는 무효화로 다시 시작된다
        if (more) setTimeout(() => relist(qc, me.id, chip), 0);
        // 읽는 사이 SSE로 온 줄은 캐시에 넣을 때(structuralSharing) 첫 쪽에 합친다 — 첫 쪽 · 다음 쪽 공통(TP6G6B4-04 · RR1-01)
        fetched.set(p, seq);
        return p;
      }
    },
    structuralSharing: (old, data) => replaceEqualDeep(old, withFetched(data as Pages | undefined, old as Pages | undefined, me.id, chip)),
    getNextPageParam: (p) => p.nextCursor,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** 쪽을 이어 붙인 목록 — 겹친 id는 앞의 것 하나 */
export const flatItems = (d: Pages | undefined): Notification[] => [...new Map((d?.pages ?? []).flatMap((p) => p.items).reverse().map((x) => [x.id, x] as const)).values()].reverse();

const editLists = (qc: QueryClient, who: string, f: (d: Pages, chip: NotifyChip) => Pages) => {
  for (const { chip } of NOTIFY_CHIPS) qc.setQueryData<Pages>(notifyKeys.list(who, chip), (d) => (d ? f(d, chip) : d));
};

/** SSE가 준 알림 한 줄을 읽어 둔 목록 맨 위에 — 읽는 중인 목록은 이 줄이 빠진 답일 수 있어 다시 읽는다 */
export function putItem(qc: QueryClient, who: string, item: Notification): void {
  const racing = qc.isFetching({ queryKey: notifyKeys.lists(who) }) > 0;
  recent.push({ seq: streamSeq, who, item });
  if (recent.length > RECENT_MAX) recent.shift();
  editLists(qc, who, (d, chip) => {
    const kinds = notifyChipKinds(chip);
    if (kinds && !(kinds as readonly string[]).includes(item.kind)) return d;
    if (!item.readAt && d.pages.some((p) => p.items.some((x) => x.id === item.id && x.readAt))) return d;
    return { ...d, pages: d.pages.map((p, i) => (i === 0 ? { ...p, items: mergeItem(p.items, item) } : p)) };
  });
  if (racing) relist(qc, who);
}

/** 화면의 줄을 읽음으로 */
export function markLocal(qc: QueryClient, who: string, hit: (n: Notification) => boolean): void {
  const at = new Date().toISOString();
  editLists(qc, who, (d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, items: p.items.map((x) => (!x.readAt && hit(x) ? { ...x, readAt: at } : x)) })) }));
}
