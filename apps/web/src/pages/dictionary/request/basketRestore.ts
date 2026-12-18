/**
 * 반려 항목 바구니 복원(F-782 · BH-approvals-123 · 127 — 목업 approvals.html returnRejected 849줄 · dictionary.html 500줄 ‘반려되어 돌아옴 · 사유’).
 * 목업은 결재자가 신청자 바구니(브라우저 저장)에 바로 쓴다. 실제로는 결재자와 신청자의 브라우저가 다르므로(D-072) 신청자가 사전 화면을 열 때
 * 내 신청 중 반려된 항목을 서버 결재 문서에서 읽어 바구니에 한 번 담는다.
 *
 * 규칙
 * 1. 대상 = 내 신청(box=mine) 사전 문서. 문서 반려(rejected)는 모든 항목(사유 ‘문서 반려 — {의견}’), 진행 중 · 완료 문서는 항목별 반려(status rejected — 그 항목의 사유).
 * 2. 한 번만: 담은 문서 · 항목 key와 그때 문서 rev를 사용자별 키로 브라우저에 보관한다(RESTORE_KEY). rev가 같으면 상세를 다시 읽지 않는다.
 * 3. 오래된 문서는 보지 않는다: 끝난 문서는 끝난 지 RESTORE_DAYS일 안만(처음 쓰는 계정이 옛 반려를 한꺼번에 받지 않게).
 * 4. 같은 항목이 이미 바구니에 있으면(결재자 = 신청자 본인이 결재함에서 돌려보냄 · ?redo) 바구니 규칙(addRows)이 합친다 — 새로 담은 수만 알린다.
 * 5. 바구니 저장이 실패하면(용량) 담았다고 표시하지 않는다(다음에 다시 시도).
 * 6. 표지는 이 브라우저에만 있다 — 다른 브라우저에서 이미 다시 신청한 항목(더 나중에 올린 내 문서에 같은 항목 · 회수 제외)은 담지 않고 표지만 남긴다(T-P3-049).
 * 7. 복원은 비동기라 목록 · 상세를 기다리는 사이 사용자가 바구니를 고칠 수 있다(TP6G7C2-02) — 바구니에 이미 있는 같은 항목은 바구니 쪽을 그대로 두고
 *    (4의 합치기 대신 — 반려 값이 사용자가 새로 담은 값을 덮지 않게), 복원 시작 뒤 바구니에서 줄이 빠졌으면(빼기 · 비우기 · 신청) 이번에는 담지 않는다
 *    (mergeRestored · watchBasketRemoval — 빈 바구니에서 시작해 담았다가 뺀 것도, TP6G7C2-RR1-01).
 */
import { useEffect } from 'react';
import type { ApprovalDetail, ApprovalItem, ApprovalSummary } from '@neodb/api-client';
import type { useApi } from '../../../context';
import { addRows, sameRow, type Basket, type BasketRow } from './basket';
import { basketSnapshot, saveBasketNow, watchBasketRemoval } from './basketStore';
import { redoRows } from './redo';

export const RESTORE_DAYS = 30;
const DAY = 864e5;
export const restoreKey = (uid: string) => `neodb-basket-restored:${uid}`;

/** 문서 ID → 그때 rev · 담은 항목 key */
export type Restored = Record<string, { rev: number; keys: string[] }>;

export function readRestored(s: Storage, uid: string): Restored {
  try {
    const v = JSON.parse(s.getItem(restoreKey(uid)) ?? '{}') as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Restored = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const o = x as { rev?: unknown; keys?: unknown };
      if (o && typeof o.rev === 'number' && Array.isArray(o.keys)) out[k] = { rev: o.rev, keys: o.keys.filter((y): y is string => typeof y === 'string') };
    }
    return out;
  } catch {
    return {};
  }
}
export function writeRestored(s: Storage, uid: string, r: Restored): boolean {
  try {
    s.setItem(restoreKey(uid), JSON.stringify(r));
    return true;
  } catch {
    return false;
  }
}

const LIVE = new Set(['da', 'biz', 'final']);
/** 상세를 읽어 볼 내 신청 — 사전 문서 · 내 것 · rev가 바뀐 것 · 끝난 지 RESTORE_DAYS일 안(회수 문서 제외 — 돌려받을 반려가 없다) */
export function restoreCandidates(list: readonly ApprovalSummary[], uid: string, seen: Restored, now: Date): ApprovalSummary[] {
  return list.filter((d) => {
    // 공통표준 신청의 항목은 바구니(기관 신청)로 다시 올릴 수 없다 — 새 판 반영에서 다시 신청한다(T-P3-604)
    if (d.type !== 'dict' || d.req !== uid || d.step === 'withdrawn' || d.common) return false;
    if (seen[d.id]?.rev === d.rev) return false;
    if (LIVE.has(d.step)) return true;
    const end = Date.parse(d.doneAt ?? d.createdAt);
    return Number.isFinite(end) && now.getTime() - end <= RESTORE_DAYS * DAY;
  });
}

/** 이 문서에서 돌려받을 항목(아직 담지 않은 것) · 문서 반려 의견 */
export function rejectedToReturn(d: Pick<ApprovalDetail, 'step' | 'items' | 'history'>, done: readonly string[]): { items: ApprovalItem[]; why: string } {
  const whole = d.step === 'rejected';
  const last = whole ? [...d.history].reverse().find((h) => h.act === 'reject') : undefined;
  const why = whole ? `문서 반려 — ${last?.why ?? ''}`.replace(/ — $/, '') : '';
  const items = d.items.filter((it) => (whole || it.status === 'rejected') && !done.includes(it.key));
  return { items, why };
}

/** 이 문서보다 나중에 올린 내 사전 문서(회수 제외) — 먼저 올린 것부터 */
export function laterDocs(list: readonly ApprovalSummary[], uid: string, d: Pick<ApprovalSummary, 'createdAt'>): ApprovalSummary[] {
  const at = Date.parse(d.createdAt);
  return list
    .filter((x) => x.type === 'dict' && x.req === uid && x.step !== 'withdrawn' && Date.parse(x.createdAt) > at)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}
/** 같은 항목 — 종류 + 항목 ID, 신규는 종류 + 이름 */
const itemId = (it: ApprovalItem) => JSON.stringify(it.op === 'add' || !it.itemId ? [it.kind, 'add', it.name] : [it.kind, 'id', it.itemId]);

/**
 * 복원 병합(규칙 7 — TP6G7C2-02). base = 복원 시작(또는 이 복원의 앞 저장) 때 바구니, cur = 지금 바구니.
 * - base에 있던 줄이 빠졌으면(비우기 · 신청 · 빼기) null — 이번에는 담지 않는다(표지도 남기지 않아 다음에 화면을 열 때 다시 돌려받는다).
 * - 지금 바구니에 같은 항목이 있으면 바구니 쪽을 그대로 둔다 — 돌려받는 반려 값은 바구니의 어느 값보다 오래됐다(사용자가 새로 담은 값을 덮지 않는다).
 * - 나머지(새 항목)는 바구니 규칙(addRows)대로 뒤에 담는다.
 */
export function mergeRestored(cur: Basket, base: Basket, rows: readonly BasketRow[]): { basket: Basket; added: number } | null {
  const keys = new Set(cur.items.map((x) => x.key));
  if (base.items.some((x) => !keys.has(x.key))) return null;
  const a = addRows(cur, rows.filter((r) => !cur.items.some((x) => sameRow(r, x))));
  return { basket: a.basket, added: a.added };
}

/** 한 번 돌기 —담은 행 수 · 그 문서 번호. 계정이 바뀌었거나(alive false) 중간에 실패하면 그때까지 담은 것만 표지에 남긴다 */
export async function restoreOnce(api: ReturnType<typeof useApi>, uid: string, s: Storage, now: Date, alive: () => boolean): Promise<{ n: number; ids: string[] }> {
  // 복원 시작 때 바구니(규칙 7) — 목록 · 상세를 기다리는 사이 사용자가 바꾼 것은 덮지 않는다
  // 시작 바구니와 견주기만으로는 빈 바구니에서 시작해 담았다가 뺀 것을 모른다 — 바뀔 때마다 줄이 빠졌는지 지켜본다(TP6G7C2-RR1-01)
  const watch = watchBasketRemoval(uid);
  try {
    return await restoreRun(api, uid, s, now, alive, watch.removed);
  } finally {
    watch.stop();
  }
}

async function restoreRun(api: ReturnType<typeof useApi>, uid: string, s: Storage, now: Date, alive: () => boolean, removed: () => boolean): Promise<{ n: number; ids: string[] }> {
  let base = basketSnapshot(uid);
  const L = await api.call('approvalsList', { query: { box: 'mine', type: 'dict', limit: 200 } });
  if (!L.ok || !alive()) return { n: 0, ids: [] };
  const seen = readRestored(s, uid);
  let n = 0;
  const ids: string[] = [];
  // 상세는 문서마다 한 번만 읽는다(나중 문서 확인과 같이 씀)
  const read = new Map<string, ApprovalDetail>();
  const get = async (id: string): Promise<ApprovalDetail | null> => {
    const had = read.get(id);
    if (had) return had;
    const r = await api.call('approvalsGet', { path: { id } });
    if (!r.ok) return null;
    read.set(id, r.data);
    return r.data;
  };
  for (const sum of restoreCandidates(L.data.items, uid, seen, now)) {
    const d = await get(sum.id);
    if (!alive()) break;
    if (!d) continue;
    const done = seen[sum.id]?.keys ?? [];
    const { items, why } = rejectedToReturn(d, done);
    // 규칙 6 — 더 나중 내 문서에 다시 올린 항목은 뺀다(남은 항목이 없으면 더 읽지 않는다)
    let back = items;
    let failed = false;
    for (const l of laterDocs(L.data.items, uid, sum)) {
      if (!back.length) break;
      const ld = await get(l.id);
      if (!ld) {
        failed = true;
        break;
      }
      const again = new Set(ld.items.map(itemId));
      back = back.filter((it) => !again.has(itemId(it)));
    }
    if (!alive()) break;
    // 다시 올렸는지 모르면 담지 않는다 — 표지도 남기지 않아 다음에 다시 본다
    if (failed) continue;
    if (back.length) {
      // 규칙 7 — 복원 시작 뒤 바구니에서 줄이 빠졌으면(빼기 · 비우기 · 신청) 이번에는 그만둔다(남은 문서도 — 표지 없음, 다음에 다시)
      if (removed()) break;
      const m = mergeRestored(basketSnapshot(uid), base, redoRows(back, why, d.id));
      if (!m) break;
      const { added } = m;
      const out = saveBasketNow(uid, m.basket);
      const saved = basketSnapshot(uid);
      // 저장이 실패하면 표지를 남기지 않는다 — 다음에 다시 담는다
      if (saved.at !== out.at) continue;
      base = saved;
      if (added) {
        n += added;
        ids.push(d.id);
      }
    }
    seen[sum.id] = { rev: d.rev,keys: [...done, ...items.map((it) => it.key)] };
    writeRestored(s, uid, seen);
  }
  return { n, ids };
}

/** 반려 항목 돌려받기 알림 문구 */
export const restoredText = (n: number, ids: readonly string[]) => `반려된 항목 ${n}건이 바구니로 돌아왔습니다(${ids.join(', ')}) — 고쳐서 다시 신청하세요`;

/** 사전 화면을 열 때 한 번(계정마다) — on = 신청 권한(dict.request)이 있을 때 */
export function useBasketRestore(api: ReturnType<typeof useApi>, uid: string, on: boolean, onDone: (text: string) => void): void {
  useEffect(() => {
    if (!on || !uid || typeof localStorage === 'undefined') return;
    let live = true;
    void restoreOnce(api, uid, localStorage, new Date(), () => live).then((r) => {
      if (live && r.n) onDone(restoredText(r.n, r.ids));
    });
    return () => {
      live = false;
    };
    // 계정 · 권한이 바뀔 때만(onDone은 매번 새 함수)
  }, [api, uid, on]);
}
