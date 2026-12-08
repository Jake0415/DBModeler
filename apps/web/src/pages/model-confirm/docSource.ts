/**
 * 캔버스가 그릴 문서 고르기(T-P2-604f — S-06 ③ · ⑦ 결함).
 * 사본 열람 판정(useSnapView)에 따라
 * - 작업본 · 검토 중(신청자 · 결재선) · 확정(다음 버전 없음) = 공동 편집 문서(live)
 * - ?snap=<문서> 사본 · 검토 중 영역의 마지막 확정본(reviewHidden) = 사본 본문으로 만든 조회 전용 문서(BH-model-004 · 008)
 * - 열 수 없음 · 열람 제한 · 위치 모름 · 확정본 없는 reviewHidden = 빈 조회 전용 문서(작업본으로 대신하지 않음 — BH-model-006 · 007)
 * 공동 편집 문서를 열어 둔 채 사본으로 바뀌면(결재 중 열람 범위 밖 — review-hidden) 부르는 쪽이 그 문서를 닫고 사본으로 다시 연다:
 * 제출본 내용이 화면 상태 · DOM에 남지 않게(BH-model-008).
 */
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Snapshot } from '@neodb/model-doc';
import { useApi } from '../../context';
import type { SnapView } from './confirmRules';
import { fetchVersions } from './useConfirmCtl';
import { HIDDEN_RETRY_MS, listAfterHidden, releaseIfServerEdit, useHiddenAt, versionsKey } from './hiddenGate';

export { HIDDEN_RETRY_MS };
import { recoverStore } from '../model/recover/store';
import { useSnapView } from './useSnapView';

export type DocSource = { kind: 'live' } | { kind: 'snap'; key: string; body: Snapshot | null };

export const LIVE: DocSource = { kind: 'live' };

/** 사본 본문 → model-doc Snapshot — 빠진 목록은 빈 목록으로(오래된 사본 · 메모 없는 사본도 그릴 수 있게). 모양이 아니면 null */
export function snapSeedOf(body: Record<string, unknown> | null | undefined): Snapshot | null {
  if (!body || typeof body !== 'object' || !body.meta || typeof body.meta !== 'object') return null;
  const list = (k: string) => (Array.isArray(body[k]) ? (body[k] as unknown[]) : []);
  return { ...body, schemaVer: typeof body.schemaVer === 'number' ? body.schemaVer : 1, entities: list('entities'), relations: list('relations'), views: list('views'), memos: list('memos') } as Snapshot;
}

/** 판정 → 그릴 문서. loading = null(정할 수 없음) */
export function docSourceOf(v: SnapView): DocSource | null {
  switch (v.kind) {
    case 'loading':
      return null;
    case 'work':
    case 'review':
    case 'confirmed':
      return LIVE;
    case 'snap':
      return { kind: 'snap', key: `snap:${v.docId}:${v.ver}:${v.snapshot.meta.at}`, body: snapSeedOf(v.snapshot.body) };
    case 'reviewHidden':
      return { kind: 'snap', key: `rh:${v.ver}:${v.base ?? ''}:${v.snapshot?.meta.at ?? ''}`, body: v.base ? snapSeedOf(v.snapshot?.body) : null };
    default:
      return { kind: 'snap', key: `none:${v.kind}`, body: null };
  }
}

/** 열람 거부(review-hidden) 직후 — 확정본이 확인될 때까지 빈 캔버스(TP2604f-01) */
export const HIDDEN: DocSource = { kind: 'snap', key: 'none:hidden', body: null };

export const sourceKey = (s: DocSource): string => (s.kind === 'live' ? 'live' : s.key);

/**
 * 화면용 — 버전 목록 · 사본 판정은 확정 신청 컨트롤러(useConfirmCtl)와 같은 캐시를 쓴다(요청이 늘지 않음).
 * 판정을 다시 읽는 동안(loading)은 앞의 결정을 유지한다 — 사본으로 떨어진 화면이 공동 편집 문서로 잠깐 돌아가지 않게.
 * 처음 열 때: 작업 중(edit) 영역의 작업본 주소는 기다리지 않고 바로 연다(406 그대로). 버전 목록을 못 읽으면 공동 편집 문서(서버가 판정).
 * 열람 거부(hiddenGate.markHidden) 뒤에는 거부 뒤에 받은 목록으로 판정이 끝날 때까지 HIDDEN(빈 캔버스) — 앞의 LIVE 결정을 쓰지 않는다.
 * 그 목록을 못 읽으면 HIDDEN을 유지하고 HIDDEN_RETRY_MS마다 다시 읽는다.
 */
export function useDocSource(o: { areaId: string; state: string; snap: string | null; perf: boolean; user?: string }): DocSource | null {
  const api = useApi();
  const hiddenAt = useHiddenAt(o.areaId);
  const vq = useQuery({ queryKey: versionsKey(o.areaId), queryFn: () => fetchVersions(api, o.areaId), enabled: !o.perf });
  const waiting = hiddenAt > 0 && !listAfterHidden(vq.dataUpdatedAt, hiddenAt);
  useQuery({ queryKey: versionsKey(o.areaId), queryFn: () => fetchVersions(api, o.areaId), enabled: !o.perf && waiting && vq.isError, refetchInterval: HIDDEN_RETRY_MS });
  // D-066: 목록이 편집 가능(edit — 반려 · 회수 뒤)으로 보이면 막힘 해제를 '판정'만 부른다. 이 목록은 캐시일 수 있어(다른 탭의 오래된 edit 등)
  // 그것만으로 풀지 않는다 — 서버에서 새로 받은 목록으로 확인하는 releaseIfServerEdit가 정한다(TP2604f-R2-01). 새 목록 응답마다 다시 판정
  const cur = vq.data?.items[0] ?? null;
  const editVer = !o.perf && o.user && cur?.state === 'edit' && listAfterHidden(vq.dataUpdatedAt, hiddenAt) ? cur.ver : null;
  useEffect(() => {
    if (editVer !== null && o.user) void releaseIfServerEdit(() => fetchVersions(api, o.areaId, { fresh: true }),recoverStore(), o.user, o.areaId, editVer);
  }, [editVer, o.user, o.areaId, vq.dataUpdatedAt, api]);
  const view = useSnapView(o.areaId, o.snap, o.perf ? null : (vq.data ?? null), vq.dataUpdatedAt);
  const last = useRef<{ area: string; snap: string | null; src: DocSource } | null>(null);
  if (o.perf) return LIVE;
  const prev = last.current && last.current.area === o.areaId && last.current.snap === o.snap ? last.current.src : null;
  let src = waiting ? HIDDEN : docSourceOf(view);
  // 거부 뒤 판정 대기(loading) — 공동 편집 문서(LIVE)로 돌아가지 않는다. 앞 결정이 사본이면 그것, 아니면 빈 캔버스(목록이 곧바로 와 HIDDEN이 한 번도 그려지지 않아도)
  if (!src && hiddenAt > 0) src = prev && prev.kind === 'snap' ? prev : HIDDEN;
  if (!src && vq.isError) src = o.snap === null ? LIVE : { kind: 'snap', key: 'none:error', body: null };
  if (!src) src = prev ?? (o.snap === null && o.state === 'edit' ? LIVE : null);
  if (src) last.current = { area: o.areaId, snap: o.snap, src };
  return src;
}
