// 할 일 고르기(T-P2-502 — 설계 §13.3) — 순수 함수. 훑기(judge.scan)가 영역 · 버전마다 짓기 방식을 정한다.
import { JUDGE_ITEM_REF_KINDS } from '@neodb/domain';

export type JudgeBuildMode = 'full' | 'items';
export type HeadState = 'building' | 'fresh' | 'stale' | 'failed';
export interface ScanHead { srcKind: 'work' | 'snap'; srcSeq: number | null; snapHash: string | null; dictGen: number; typeGen: number; policyGen: number; rulesVer: number; state: HeadState; /** 계획 때 본 머리 갱신 시각(updated_at 글자 그대로 — 마이크로초까지). mark는 이 값이 그대로일 때만 적용(TPG6F16-02) */ at?: string }
/** 투영 대상 — 영역마다 edit · review 버전 + 마지막 confirmed 하나(D-055 · 확인 필요 6) */
export interface ScanTarget { areaId: string; ver: number; state: 'edit' | 'review' | 'confirmed'; snapHash: string | null; maxSeq: number; head: ScanHead | null }
export interface DirtyRef { kind: 'dict' | 'type' | 'policy'; gen: number; refKind: string; refKey: string }
export interface JudgeGens { dict: number; type: number; policy: number }
export type ScanDecision =
  | { action: 'none' }
  /** markStale = 세대가 올랐는데 머리가 fresh — 짓기 전에 ‘판정 갱신 중’(stale) 표시(상태만, R1-01) */
  | { action: 'build'; mode: JudgeBuildMode; reason: 'new' | 'rules' | 'source' | 'state' | 'all' | 'gens'; markStale: boolean }
  /** 세대만 올랐고 영향 항목이 없음 — markJudgeHead로 기준만 올린다 */
  | { action: 'mark' };

const genOf = (h: ScanHead, k: DirtyRef['kind']) => (k === 'dict' ? h.dictGen : k === 'type' ? h.typeGen : h.policyGen);

/** 그 머리가 아직 반영하지 못한 바뀐 참조(종류마다 머리 세대보다 큰 세대) */
export function headDirty(h: ScanHead, dirty: readonly DirtyRef[]): DirtyRef[] {
  return dirty.filter((d) => d.gen > genOf(h, d.kind));
}

/** 머리 전체를 다시 지어야 하는 바뀐 참조 — 정책(*) · 타입 매핑 *(논리 타입 표) · 사전 종류 *(TRUNCATE) */
export function needsFull(refs: readonly DirtyRef[]): boolean {
  return refs.some((r) => r.refKind === 'policy' || r.refKey === '*' && (r.refKind === 'type_map' || (JUDGE_ITEM_REF_KINDS as readonly string[]).includes(r.refKind)));
}

/** 세대가 머리보다 앞섰나 */
export const gensBehind = (h: ScanHead, g: JudgeGens): boolean => h.dictGen < g.dict || h.typeGen < g.type || h.policyGen < g.policy;

/**
 * 짓기 방식 — 순서대로 처음 맞는 것:
 * 1. 머리 없음 → full(new) · 2. rules_ver < JUDGE_RULES_VER → full(rules)
 * 3. 원본이 바뀜(작업본: 최신 순번 > 머리 src_seq 또는 머리가 확정본 / 확정본 · 제출본: 머리 해시 ≠ 그 버전 스냅샷 해시) → full(source)
 * 4. 머리 stale · failed · building(재구축 요청 · 실패 재시도 · 끝나지 않은 첫 구축) → full(state)
 * 5. 세대 앞섬 — 반영 못 한 바뀐 참조에 policy · * 가 있으면 full(all), 영향 항목이 있으면 items(gens), 없으면 mark
 * affected = 이 머리의 반영 못 한 참조(headDirty)로 찾은 영향 항목 수(judge-store affectedItems — 부르는 쪽이 DB에서).
 */
export function decideTarget(t: ScanTarget, gens: JudgeGens, dirty: readonly DirtyRef[], affected: number, rulesVer: number): ScanDecision {
  const h = t.head;
  if (!h) return { action: 'build', mode: 'full', reason: 'new', markStale: false };
  const markStale = h.state === 'fresh' && gensBehind(h, gens);
  if (h.rulesVer < rulesVer) return { action: 'build', mode: 'full', reason: 'rules', markStale };
  const srcChanged = t.state === 'edit' ? h.srcKind !== 'work' || t.maxSeq > (h.srcSeq ?? -1) : h.srcKind !== 'snap' || h.snapHash !== t.snapHash;
  if (srcChanged) return { action: 'build', mode: 'full', reason: 'source', markStale };
  if (h.state !== 'fresh') return { action: 'build', mode: 'full', reason: 'state', markStale: false };
  if (!gensBehind(h, gens)) return { action: 'none' };
  const refs = headDirty(h, dirty);
  if (needsFull(refs)) return { action: 'build', mode: 'full', reason: 'all', markStale };
  if (affected > 0) return { action: 'build', mode: 'items', reason: 'gens', markStale };
  return { action: 'mark' };
}
