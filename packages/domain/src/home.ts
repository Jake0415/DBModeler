/**
 * 홈 집계(T-P5-001 — BH-home ‘API 없는 행’ 004 ~ 006 · 010 · 012 · 017 ~ 019 · 021 · 022 · 026 · 033 · 038 ~ 040 · 043 · 045 · 046 · N-04).
 * operation = GET /api/v1/home/summary(homeGetSummary — packages/api-client/contract/fragments/home.openapi.json). 서버 002가 채우고 화면 006이 그린다.
 * 여기에는 응답 모양과, 서버 · 화면이 똑같이 써야 하는 작은 판정만 둔다(목업 home.html).
 */
import type { LineStep } from './index.js';

/** 표의 상위 건수(긴급 · 오래 머무는 결재 · 막힘 사유 · 내 결재 — 목업 ‘상위 5’) */
export const HOME_TOP = 5;
/** 내 계정 사용 기한 행을 보이는 남은 날(BH-home-018 · N-04 — 14일 이하) */
export const HOME_ACCOUNT_DUE_DAYS = 14;
/** 막힘 사유 한 묶음에 싣는 문서 번호 수(BH-home-040 — 최대 3) */
export const HOME_BLOCK_DOCS = 3;

const DAY = 86_400_000;
/** 사용 기한까지 남은 날(오늘 = 0) — 14일 이하일 때만, 지났거나 기한 없음 = null. today · until = KST 날짜 */
export function homeAccountDue(until: string | null | undefined, today: string): number | null {
  if (!until) return null;
  const n = Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
  return n >= 0 && n <= HOME_ACCOUNT_DUE_DAYS ? n : null;
}

export interface HomeFlowStage { step: LineStep; n: number; avgDays: number | null }
/** 병목(BH-home-039) — 대기 단계 중 평균 머문 일수가 기한(slaDays) 이상인 가장 느린 단계. 같으면 앞 단계 */
export function homeBottleneck(stages: readonly HomeFlowStage[], slaDays: number): { step: LineStep; avgDays: number } | null {
  let best: { step: LineStep; avgDays: number } | null = null;
  for (const s of stages) {
    if (!s.n || s.avgDays === null || s.avgDays < slaDays) continue;
    if (!best || s.avgDays > best.avgDays) best = { step: s.step, avgDays: s.avgDays };
  }
  return best;
}

/** 업무 영역 다음 행동 종류(BH-home-026) — review: 결재 문서 링크 · next: [다음 버전 시작] · start: [모델 엑셀 가져오기] · [모델 시작] · empty: ‘모델 없음’ · align: [표준 맞추기] · linkWait: ‘{번호} 완료 후 확정’ · submit: [확정 신청] */
export const HOME_AREA_NEXT = ['review', 'next', 'start', 'empty', 'align', 'linkWait', 'submit'] as const;
export type HomeAreaNextKind = (typeof HOME_AREA_NEXT)[number];
export interface HomeAreaNextInput {
  state: 'edit' | 'review' | 'confirmed';
  entities: number;
  /** 미준수 수 */
  bad: number;
  /** 진행 중인 연결 신청이 있다(열람 여부와 무관 — 볼 수 없는 신청도 센다, TP5001-05) */
  linkPending: boolean;
  /** 그 신청 중 부른 사람이 볼 수 있는 문서 번호(rules docVisibility) — 없으면 빈 목록 */
  linkDocs: readonly string[];
  /** 검토 중 문서(볼 수 있는 것만) */
  docId: string | null;
  /** model.edit(그 영역) */
  canEdit: boolean;
}
/** linkWait — docId = 볼 수 있는 첫 번호(없으면 null) · docIds = 볼 수 있는 번호 전부(목업 a.open) */
export type HomeAreaNext = { kind: 'review'; docId: string | null } | { kind: 'linkWait'; docId: string | null; docIds: string[] } | { kind: Exclude<HomeAreaNextKind, 'review' | 'linkWait'> };
/** 연결 신청 대기 문구(목업 home.html 146줄 ‘{번호들} 완료 후 확정’) — 볼 수 있는 번호가 없으면 번호 없이 */
export const homeLinkWaitText = (docIds: readonly string[]): string => `${docIds.length ? docIds.join(', ') : '연결 신청'} 완료 후 확정`;
/** 순서는 목업 그대로 — 검토 중 → 확정 → 엔터티 없음 → 미준수 → 연결 신청 진행 중 → 그 밖 */
export function homeAreaNext(a: HomeAreaNextInput): HomeAreaNext {
  if (a.state === 'review') return { kind: 'review', docId: a.docId };
  if (a.state === 'confirmed') return { kind: 'next' };
  if (!a.entities) return { kind: a.canEdit ? 'start' : 'empty' };
  if (a.bad > 0) return { kind: 'align' };
  if (a.linkPending) return { kind: 'linkWait', docId: a.linkDocs[0] ?? null, docIds: [...a.linkDocs] };
  return { kind: 'submit' };
}
