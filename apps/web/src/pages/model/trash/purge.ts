/**
 * 지운 항목 완전히 지우기(T-P3-015a — BH-model-514 · 516 · F-529, 목업 model.html 2505 ~ 2516). 서버가 최신 저장본에 대고 지우고 감사를 남긴다.
 * 본 항목 키 전부(domain trashItemKey)를 보내 그사이 묶음이 바뀌었으면 아무것도 지우지 않는다(409 changed · gone).
 */
import type { ApiClient, TrashGroup, TrashStaleConflict } from '@neodb/api-client';
import { trashItemKey } from '@neodb/domain';
import { actorRefused } from '../../../session/actor';
import { failureSentence } from '../../../session/failure';
import type { DelGroup } from './groups';

export const PURGE_GONE = '지운 항목을 찾지 못했습니다 — 이미 되살렸거나 완전히 지웠습니다';
export const PURGE_CHANGED = '그사이 다른 탭 · 동료가 저장해 최신 저장본을 불러왔습니다 — 지운 항목을 다시 확인한 뒤 하세요. 아무것도 지우지 않았습니다';
export const PURGE_WAIT = '최신 저장본을 불러오는 중입니다 — 다 불러온 뒤 다시 확인하세요';

export const purgeKeys = (g: Pick<DelGroup, 'items'>): string[] => g.items.map((i) => trashItemKey(i));

export interface PurgeReq {
  areaId: string;
  ver: number;
  grp: string;
  itemKeys: string[];
  /** Idempotency-Key */
  key: string;
}
/** changed의 group = 서버의 최신 묶음(409 detail.group) · seq = 그 묶음을 판정한 저장 순번(detail.seq — 있을 때만, F-1160) */
export type PurgeResult = { kind: 'done' | 'gone' | 'actor' } | { kind: 'changed'; group: TrashGroup | null; seq?: number } | { kind: 'fail'; text: string };
type Raw = Awaited<ReturnType<typeof purgeTrash>>;

export const purgeTrash = (api: ApiClient, q: PurgeReq) =>
  api.call('modelVersionsPurgeTrash', { path: { areaId: q.areaId, ver: q.ver }, body: { grp: q.grp, itemKeys: q.itemKeys }, headers: { 'Idempotency-Key': q.key } });

export function purgeResultOf(r: Raw): PurgeResult {
  if (r.ok) return { kind: 'done' };
  if (actorRefused(r)) return { kind: 'actor' };
  if (r.error.code === 'CONFLICT_STALE_REVISION') {
    const d = r.error.detail as Partial<TrashStaleConflict['detail']> | undefined;
    if (d?.reason === 'gone') return { kind: 'gone' };
    const seq = d?.seq;
    return { kind: 'changed', group: d?.group ?? null, ...(typeof seq === 'number' && Number.isSafeInteger(seq) && seq >= 0 ? { seq } : {}) };
  }
  return { kind: 'fail', text: failureSentence('완전히 지우지 않았습니다', r.status > 0 && r.status < 500 ? r.error : undefined) };
}
