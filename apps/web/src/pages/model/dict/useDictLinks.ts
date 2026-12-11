// 이 버전이 쓰는 용어 중 지금 사전에서 삭제된 것(BH-model-536 · 537 · F-809) · 문서에 남은 사람 이름(F-530)
import { useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient } from '@neodb/api-client';
import type { LiveItems } from '@neodb/model-doc';
import { onCrossTab } from '../../../shell/crossTab';

/** 조회 키 머리 — 알림 구독(NotifyWatch)이 무효화한다 */
export const DICT_LINKS_KEY = 'model-dict-links';
const EMPTY: ReadonlySet<string> = new Set();

/**
 * 삭제된 용어 이름 — 표준(ok) 속성이 하나도 없으면 묻지 않는다. 읽지 못하면 빈 집합(표시 없음).
 * 서버는 저장본의 표준 이름을 지금 사전과 견주므로 다음 때 다시 읽는다(TP315A-04 — 정해진 간격으로 묻지 않는다):
 * 표준 이름이 바뀌어 저장됨(saved) · 다른 탭의 저장 알림(사전 변경 포함 — crossTab) · 서버 알림(NotifyWatch — DICT_LINKS_KEY 무효화) · 창으로 돌아옴.
 */
export function useGoneTerms(api: ApiClient, areaId: string, ver: number | null, items: Pick<LiveItems, 'entities'>, on: boolean, saved: { seq: number; waiting: boolean } = { seq: 0, waiting: false }): ReadonlySet<string> {
  const qc = useQueryClient();
  const names = useMemo(() => [...new Set(items.entities.flatMap((e) => (e.ref ? [] : e.attrs.filter((a) => a.s === 'ok').map((a) => a.name))))].sort().join('\n'), [items.entities]);
  const enabled = on && ver !== null && names !== '';
  const q = useQuery({
    queryKey: [DICT_LINKS_KEY, areaId, ver],
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsGetDictLinks', { path: { areaId, ver: ver! }, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.goneTerms;
    },
    enabled,
    refetchOnWindowFocus: true,
    retry: false,
  });
  // 표준 이름이 바뀌면 그 변경이 저장된 뒤 한 번 — 동료의 변경은 순번 알림(seq)이 늦게 올 수 있어 그때도 한 번 더
  const place = `${areaId}/${ver}`;
  /** names = 마지막으로 물은 표준 이름 · dirty = 저장을 기다린 변경이 있음 · late = 물은 때의 순번(더 오르면 한 번 더, null = 끝) */
  const read = useRef({ place, names: '', dirty: false, late: null as number | null });
  const { waiting, seq } = saved;
  useEffect(() => {
    if (read.current.place !== place) read.current = { place, names: '', dirty: false, late: null };
    const w = read.current;
    if (!enabled) return;
    if (waiting) {
      if (w.names !== names) w.dirty = true;
      return;
    }
    const first = w.names === '' && !w.dirty; // 조회가 켜지면서 스스로 읽는다
    const changed = w.names !== names || w.dirty;
    if (!changed && (w.late === null || w.late === seq)) return;
    read.current = { place, names, dirty: false, late: changed && !first ? seq : null };
    if (!first) void q.refetch();
  }, [place, names, seq, waiting, enabled]);
  useEffect(() => {
    if (!enabled) return;
    return onCrossTab((m) => {
      if (m.kind === 'state') void qc.invalidateQueries({ queryKey: [DICT_LINKS_KEY] });
    });
  }, [enabled, qc]);
  return useMemo(() => (q.data?.length ? new Set(q.data) : EMPTY), [q.data]);
}

/** 이 버전 문서에 남은 사람 id → 이름 — 없으면(지워진 계정 · 못 읽음) undefined */
export function usePeople(api: ApiClient, areaId: string, ver: number, on: boolean): (id: string) => string | undefined {
  const q = useQuery({
    queryKey: ['model-people', areaId, ver],
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsListPeople', { path: { areaId, ver }, signal });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.items;
    },
    enabled: on,
    retry: false,
  });
  const map = useMemo(() => new Map((q.data ?? []).map((x) => [x.id, x.name])), [q.data]);
  return (id) => map.get(id);
}
