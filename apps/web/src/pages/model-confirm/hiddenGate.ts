/**
 * 열람 거부 문(T-P2-604f · TP2604f-01 · 03) — collab 닫기 사유 review-hidden을 받은 영역.
 * markHidden: 그 영역의 사본(model-snap — 제출본 본문 포함) · 결재 상세(model-review-doc) 질의를 취소하고 캐시에서 지운 뒤 버전 목록을 다시 읽는다.
 * 거부 시각(hiddenAt) 뒤에 받은 버전 목록으로만 사본 · 결재 상세를 다시 조회한다 — 그 전의 목록(제출본을 보던 판정)으로 캐시가 다시 채워지지 않게.
 */
import { useQuery, type QueryClient } from '@tanstack/react-query';

/** 열람 거부 뒤 목록 · 확정본 사본을 못 읽었을 때 다시 읽는 간격(ms) */
export const HIDDEN_RETRY_MS = 3000;

export const versionsKey = (areaId: string) => ['model-versions', areaId] as const;
export const hiddenKey = (areaId: string) => ['model-hidden', areaId] as const;
export const snapKeyPrefix = (areaId: string) => ['model-snap', areaId] as const;
export const reviewDocKeyPrefix = (areaId: string) => ['model-review-doc', areaId] as const;

/** 이 영역의 마지막 열람 거부 시각(ms) — 없으면 0 */
export function useHiddenAt(areaId: string): number {
  const q = useQuery({ queryKey: hiddenKey(areaId), queryFn: () => 0, enabled: false, staleTime: Infinity, gcTime: Infinity, initialData: 0 });
  return q.data;
}

/** 거부 시각 뒤에 받은 목록인가(거부가 없었으면 언제나 참) — markHidden이 목록을 비우므로 남은 목록(listAt > 0)은 거부 뒤에 받은 것 */
export const listAfterHidden = (listAt: number, hiddenAt: number): boolean => hiddenAt === 0 || (listAt > 0 && listAt >= hiddenAt);

export function markHidden(qc: QueryClient, areaId: string, now = Date.now()): void {
  qc.setQueryData(hiddenKey(areaId), now);
  for (const key of [snapKeyPrefix(areaId), reviewDocKeyPrefix(areaId)]) {
    void qc.cancelQueries({ queryKey: key });
    qc.removeQueries({ queryKey: key });
  }
  // 목록도 비우고 다시 읽는다(resetQueries — 진행 중 조회 취소) — 그래서 거부 뒤 남아 있는 목록은 모두 거부 뒤에 받은 것
  void qc.resetQueries({ queryKey: versionsKey(areaId) });
}
