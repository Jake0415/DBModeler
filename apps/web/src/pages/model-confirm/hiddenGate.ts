/**
 * 열람 거부 문(T-P2-604f · TP2604f-01 · 03) — collab 닫기 사유 review-hidden을 받은 영역.
 * markHidden: 그 영역의 사본(model-snap — 제출본 본문 포함) · 결재 상세(model-review-doc) 질의를 취소하고 캐시에서 지운 뒤 버전 목록을 다시 읽는다.
 * 거부 시각(hiddenAt) 뒤에 받은 버전 목록으로만 사본 · 결재 상세를 다시 조회한다 — 그 전의 목록(제출본을 보던 판정)으로 캐시가 다시 채워지지 않게.
 */
import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { RecoverStore } from '../model/recover/store';
import type { ModelVersionList } from './modelVersionsPort';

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

/**
 * 복구 사본 막힘(D-066) 해제 판정 — 막힘을 푸는 곳은 여기 하나다(TP2604f-R2-01).
 * 푸는 근거는 '막힘이 생긴 뒤에 시작해 서버에서 새로 받은 버전 목록'뿐이다. 캐시 · placeholder · 이전 판정
 * (예: 다른 탭이 거부 전에 받아 둔 edit 목록, 이 화면이 열리기 전 응답)으로는 풀지 않는다 —
 * 그 목록이 오래됐으면 공유 표식이 지워져, 메모리 막힘이 없는 탭의 get · list가 결재 중 사본을 다시 준다.
 * 1) 이 영역 · 버전이 막혀 있지 않으면 아무것도 하지 않는다(요청 없음).
 * 2) 목록을 지금 직접 새로 받아(React Query 캐시 · 브라우저 HTTP 캐시를 거치지 않음 — fetchList는 fresh 요청) 지금 버전이 같은 버전 · edit(반려 · 회수)일 때만,
 * 3) 표식 시각 < 그 요청을 보낸 시각인 막힘만 푼다 — 요청 도중 · 뒤에 다시 막혔으면(재제출 뒤 거부) 그대로 둔다.
 *    공유 표식의 조회 · 비교 · 삭제는 store.unblock 안에서 트랜잭션 하나(TP2604f-R3-01).
 * 목록을 못 읽거나 review · 다른 버전이면 막힘을 그대로 둔다(다음 목록 응답 때 다시 판정). 결과 = 풀었나
 */
export async function releaseIfServerEdit(fetchList: () => Promise<ModelVersionList>, store: RecoverStore, user: string, area: string, ver: number, now: () => number = Date.now): Promise<boolean> {
  if ((await store.blockedAt(user, area, ver)) === null) return false;
  const since = now();
  let cur: ModelVersionList['items'][number] | null;
  try {
    cur = (await fetchList()).items[0] ?? null;
  } catch {
    return false;
  }
  if (cur?.ver !== ver || cur.state !== 'edit') return false;
  await store.unblock(user, area, ver, since);
  return (await store.blockedAt(user, area, ver)) === null;
}

export function markHidden(qc: QueryClient, areaId: string, now = Date.now()): void {
  qc.setQueryData(hiddenKey(areaId), now);
  for (const key of [snapKeyPrefix(areaId), reviewDocKeyPrefix(areaId)]) {
    void qc.cancelQueries({ queryKey: key });
    qc.removeQueries({ queryKey: key });
  }
  // 목록도 비우고 다시 읽는다(resetQueries — 진행 중 조회 취소) — 그래서 거부 뒤 남아 있는 목록은 모두 거부 뒤에 받은 것
  void qc.resetQueries({ queryKey: versionsKey(areaId) });
}
