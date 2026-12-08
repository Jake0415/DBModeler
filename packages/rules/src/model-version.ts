import type { ModelVersionAct, ModelVersionState } from '@neodb/domain';

/**
 * 모델 버전 상태 전이(T-P2-401) — 설계 §4.2 model.model_versions(state edit/review/confirmed) · §13.4(반려 · 회수되면 edit로 돌아가 편집 재개).
 * 확정본은 바뀌지 않는다: 확정 뒤 편집은 다음 ver를 edit로 새 행(nextModelVersion). 결재 단계 전이(누가 · 사유)는 결재 전이표(T-P2-201 · 601) 몫.
 */
export interface ModelVersionTransition {
  from: ModelVersionState;
  act: ModelVersionAct;
  to: ModelVersionState;
}

/** 허용 전이 표 — 여기 없는 조합은 모두 거부 */
export const MODEL_VERSION_TRANSITIONS: readonly ModelVersionTransition[] = [
  { from: 'edit', act: 'submit', to: 'review' },
  { from: 'review', act: 'reject', to: 'edit' },
  { from: 'review', act: 'withdraw', to: 'edit' },
  { from: 'review', act: 'confirm', to: 'confirmed' },
];

/** 거부 이유 — CONFIRMED_IMMUTABLE 확정본은 전이 없음(다음 버전을 만든다) · NOT_ALLOWED 표에 없는 조합 */
export type VersionTransitionResult = { ok: true; to: ModelVersionState } | { ok: false; reason: 'CONFIRMED_IMMUTABLE' | 'NOT_ALLOWED' };

export function versionTransition(state: ModelVersionState, act: ModelVersionAct): VersionTransitionResult {
  if (state === 'confirmed') return { ok: false, reason: 'CONFIRMED_IMMUTABLE' };
  const t = MODEL_VERSION_TRANSITIONS.find((x) => x.from === state && x.act === act);
  return t ? { ok: true, to: t.to } : { ok: false, reason: 'NOT_ALLOWED' };
}

/** 상태 쌍으로 묻기(행위 무관) — DB 갱신 전 검사용 */
export const canVersionTransition = (from: ModelVersionState, to: ModelVersionState): boolean =>
  MODEL_VERSION_TRANSITIONS.some((x) => x.from === from && x.to === to);

export type NextVersionResult = { ok: true; ver: number; state: 'edit'; baseVer: number } | { ok: false; reason: 'NOT_CONFIRMED' };

/** 확정된 버전 다음의 작업 버전 — 확정 전이면 거부(영역마다 확정 안 된 버전은 하나 — DB 부분 고유 색인도 막는다) */
export function nextModelVersion(cur: { ver: number; state: ModelVersionState }): NextVersionResult {
  if (cur.state !== 'confirmed') return { ok: false, reason: 'NOT_CONFIRMED' };
  return { ok: true, ver: cur.ver + 1, state: 'edit', baseVer: cur.ver };
}

/**
 * 다음 작업 버전 시작(T-P2-602a2 — modelVersionsStartNext · 목업 app.js startNextVersion 721 ~ 729줄 · CX9-04). latest = 영역의 가장 높은 ver 행, expectVer = 화면이 본 확정 버전.
 * - create: 최신이 기대한 확정본 — nextModelVersion 그대로(ver + 1 · edit · baseVer). 내용 = 확정 스냅샷(지운 항목 없음)에서 새 Y.Doc(602c 몫).
 * - open: 이미 열린 다음 버전(baseVer = expectVer) — 605 최종 승인이 확정 때 만든 행 · 다른 탭 · 두 번 누름. 그것을 돌려준다(멱등, 새 행 없음).
 * - stale: 기대 버전이 낡음(그사이 더 확정됨 · 다른 기준의 작업 버전) — 409 CONFLICT_STATE detail { ver, state } → 화면이 그 버전을 연다.
 * - not_confirmed: 기대 버전이 아직 작업 · 결재 중 — 409 CONFLICT_STATE(nextModelVersion NOT_CONFIRMED).
 */
export type StartNextVersionResult =
  | { kind: 'create'; ver: number; state: 'edit'; baseVer: number }
  | { kind: 'open'; ver: number; state: 'edit' | 'review'; baseVer: number }
  | { kind: 'stale' | 'not_confirmed'; ver: number; state: ModelVersionState };

export function startNextModelVersion(latest: { ver: number; state: ModelVersionState; baseVer: number | null }, expectVer: number): StartNextVersionResult {
  if (latest.state !== 'confirmed' && latest.baseVer === expectVer && latest.ver === expectVer + 1) return { kind: 'open', ver: latest.ver, state: latest.state, baseVer: expectVer };
  if (latest.ver !== expectVer) return latest.ver > expectVer ? { kind: 'stale', ver: latest.ver, state: latest.state } : { kind: 'not_confirmed', ver: latest.ver, state: latest.state };
  const n = nextModelVersion(latest);
  return n.ok ? { kind: 'create', ver: n.ver, state: n.state, baseVer: n.baseVer } : { kind: 'not_confirmed', ver: latest.ver, state: latest.state };
}
