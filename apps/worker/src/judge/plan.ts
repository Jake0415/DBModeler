// 할 일 고르기(T-P2-502) — 순수 함수.
export type JudgeBuildMode = 'full' | 'items';
export interface ScanHead { srcKind: 'work' | 'snap'; srcSeq: number | null; snapHash: string | null; dictGen: number; typeGen: number; policyGen: number; rulesVer: number; state: 'building' | 'fresh' | 'stale' | 'failed' }
export interface ScanTarget { areaId: string; ver: number; state: 'edit' | 'review' | 'confirmed'; snapHash: string | null; maxSeq: number; head: ScanHead | null }
export interface DirtyRef { kind: 'dict' | 'type' | 'policy'; gen: number; refKind: string; refKey: string }
export type ScanDecision =
  | { action: 'none' }
  | { action: 'build'; mode: JudgeBuildMode; reason: string; markStale: boolean }
  | { action: 'mark' };

export function decideTarget(_t: ScanTarget, _gens: { dict: number; type: number; policy: number }, _dirty: readonly DirtyRef[], _affected: number, _rulesVer: number): ScanDecision {
  return { action: 'none' };
}
