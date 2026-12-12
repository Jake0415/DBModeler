/**
 * 열람이 거절된 제출 사본 기록 — 상태 모델 하나(G6F5-R1-02 · R2-01 · R3-01).
 * - 값 = 사본 id → 그 사본의 403(detail.reason snapshot)을 받은 시각.
 * - 거절한 사본은 선택지에서 빼고 다시 묻지 않는다. 거절을 받은 시각 **뒤에** 받은 버전 목록이 그 사본을 다시 줄 때만(권한이 돌아옴) 다시 보인다.
 *   거절 전에 받은 목록(만들기 요청 중 먼저 도착한 목록 포함)으로는 되살리지 않는다.
 */
import type { ModelVersionSummary } from '@neodb/api-client';

export type GoneSnaps = ReadonlyMap<string, number>;
/** 받은 버전 목록 — 받은 시각과 그 목록이 준 제출 사본 id */
export interface VerListAt {
  readonly at: number;
  readonly ids: readonly string[];
}

/** 사본 열람 거절을 기록한다(같은 사본을 다시 거절받으면 더 늦은 시각으로) */
export const denySnap = (g: GoneSnaps, id: string, at: number): GoneSnaps => new Map(g).set(id, Math.max(at, g.get(id) ?? 0));

/** 버전 목록이 준 결재 중 제출 사본 id(목업 123줄 ③ — verOptionsOf와 같은 행) */
export const listSnapIdsOf = (versions: ReadonlyArray<Pick<ModelVersionSummary, 'state' | 'docId'>> | null): string[] =>
  (versions ?? []).filter((x) => x.state === 'review' && x.docId).map((x) => x.docId!);

/** 지금 목록 기준 판정 — hidden = 선택지에서 뺄 사본, back = 거절 뒤 받은 목록이 다시 준 사본(기록을 지우고 다시 보인다 — 판정한 거절 시각과 함께) */
export function goneSplit(g: GoneSnaps, list: VerListAt | null): { hidden: ReadonlySet<string>; back: ReadonlyArray<readonly [string, number]> } {
  const hidden = new Set<string>();
  const back: Array<readonly [string, number]> = [];
  for (const [id, at] of g) {
    if (list && list.at > at && list.ids.includes(id)) back.push([id, at]);
    else hidden.add(id);
  }
  return { hidden, back };
}

/** 다시 보일 사본의 기록을 지운다 — 판정한 뒤 그 사본을 또 거절받았으면(시각이 바뀜) 그대로 둔다 */
export function forgetSnaps(g: GoneSnaps, back: ReadonlyArray<readonly [string, number]>): GoneSnaps {
  const n = new Map(g);
  for (const [id, at] of back) if (n.get(id) === at) n.delete(id);
  return n.size === g.size ? g : n;
}
