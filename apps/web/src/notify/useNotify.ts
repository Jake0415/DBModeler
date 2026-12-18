/**
 * 알림 자료(T-P3-703) — 안 읽음 수 · 목록 · 읽음. 캐시 키에 사용자 id가 들어 앞 사람 것이 섞이지 않는다(계정 정체가 바뀌면 D-056이 통째로 비움).
 * - 안 읽음 수: SSE(ready · notification · read)와 목록 · 읽음 응답이 넣는다 — 이것만을 위한 조회는 하지 않는다(세션 유휴 시각을 늘리지 않게).
 * - 목록: 패널이 열려 있을 때만 읽는다. 새 알림은 SSE가 준 줄을 그대로 끼워 넣는다.
 */
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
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
      for (let i = 1; ; i++) {
        const seq = streamSeq;
        const p = await fetchPage(api, chip, pageParam, 50, signal);
        const stale = seq !== streamSeq;
        if (stale && i < RELOAD_MAX && !signal.aborted && gateNow() === 'open') continue;
        if (pageParam === null && !stale && !signal.aborted) setUnread(qc, me.id, p.unread);
        // F-1121 — 다시 읽기를 다 써도 옛 답이면(안 읽음 수는 SSE 값 그대로) 이 답을 넣은 뒤 한 번 더 읽는다 — 자료가 생긴 조회는 무효화로 다시 시작된다
        if (stale && !signal.aborted && gateNow() === 'open') setTimeout(() => void qc.invalidateQueries({ queryKey: notifyKeys.list(me.id, chip) }), 0);
        return p;
      }
    },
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
  editLists(qc, who, (d, chip) => {
    const kinds = notifyChipKinds(chip);
    if (kinds && !(kinds as readonly string[]).includes(item.kind)) return d;
    return { ...d, pages: d.pages.map((p, i) => (i === 0 ? { ...p, items: mergeItem(p.items, item) } : p)) };
  });
  if (racing) void qc.invalidateQueries({ queryKey: notifyKeys.lists(who) });
}

/** 화면의 줄을 읽음으로 */
export function markLocal(qc: QueryClient, who: string, hit: (n: Notification) => boolean): void {
  const at = new Date().toISOString();
  editLists(qc, who, (d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, items: p.items.map((x) => (!x.readAt && hit(x) ? { ...x, readAt: at } : x)) })) }));
}
