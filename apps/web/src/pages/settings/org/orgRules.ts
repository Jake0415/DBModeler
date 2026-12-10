/**
 * 설정 › 기관 탭 › 결재(SC-40 — T-P2-205 최소분) 순수 함수 — 목업 settings.html 62 ~ 84줄 · 275줄(fdT) · 437줄(drawLast).
 * 결재 정책 = approvalsGetPolicy / approvalsUpdatePolicy(finalDict · selfAppr · ver). 결재선 템플릿 · 운영 목표 · 확인 대기 띠 · 느슨해지는 변경 확인 요청은 P4.
 */
import type { ApprovalPolicy } from '@neodb/api-client';

/** 편집값 — 사용자가 고친 칸만 든다(고치지 않은 칸은 늘 서버의 최신 정책을 따른다 — TP2205-01) */
export type OrgDraft = Partial<Pick<ApprovalPolicy, 'finalDict' | 'selfAppr'>>;
export type OrgPolicy = Required<OrgDraft>;
/**
 * 저장 · 409 정리 상태(잠금) — 탭이 언마운트돼도 남게 설정 페이지가 든다(TP2205-R2-01).
 * saving = 저장 요청 중, rebasing = 409 뒤 최신 정책을 받는 중, failed = 최신 정책을 받지 못함(다시 시도 전까지 잠김).
 * base · mine = 저장 시점의 정책 · 편집값(최신 판 위에 다시 얹을 것). 복구 중 일반 조회의 캐시가 비어 있으면 base로 그린다(TP2205-R3-01)
 */
export type OrgSync = { phase: 'saving' } | { phase: 'rebasing' | 'failed'; base: ApprovalPolicy; mine: OrgDraft | null } | null;
const ORG_KEYS = ['finalDict', 'selfAppr'] as const;
export const ORG_FIELD_NAME: Readonly<Record<(typeof ORG_KEYS)[number], string>> = { finalDict: '사전 신청 최종 승인', selfAppr: '자기 승인' };

/** ‘사전 신청 최종 승인’ 옆 글 — owners = 사용 중인 기관 담당자 수(사용자 목록을 못 받으면 null) */
export function finText(on: boolean, owners: number | null): string {
  if (!on) return '사용 안 함 — DA 승인으로 반영';
  return owners === null ? '사용 · 기관 담당자 역할' : `사용 · 기관 담당자 역할 ${owners}명`;
}

const p2 = (n: number) => String(n).padStart(2, '0');
/** 마지막 변경 — 정책 판의 누가 · 언제(감사 로그 기준 행 대신 정책 저장 기록 하나 — 결재선 · 자기 승인 행에 같이) */
export function lastChangeText(p: Pick<ApprovalPolicy, 'updatedAt' | 'updatedBy'>, nameOf: (id: string) => string): string {
  if (!p.updatedAt) return '';
  const d = new Date(p.updatedAt);
  const ymd = Number.isNaN(d.getTime()) ? p.updatedAt.slice(0, 10) : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  return `마지막 변경: ${p.updatedBy ? nameOf(p.updatedBy) : '—'} · ${ymd}`;
}

/** 저장한 결재 정책 변경 문장(목업 settings.html 493 ~ 495줄 — ‘자기 승인: 허용 → 비허용’ · ‘결재선: 사전 최종 승인 켬’) */
export function orgChanges(before: OrgPolicy, after: OrgPolicy): string[] {
  const out: string[] = [];
  const yn = (on: boolean) => (on ? '허용' : '비허용');
  if (before.selfAppr !== after.selfAppr) out.push(`자기 승인: ${yn(before.selfAppr)} → ${yn(after.selfAppr)}`);
  if (before.finalDict !== after.finalDict) out.push(`결재선: 사전 최종 승인 ${after.finalDict ? '켬' : '끔'}`);
  return out;
}

/** 저장하지 않은 변경 수 — draft null = 편집 없음 */
export function orgDirtyN(base: OrgPolicy, draft: OrgDraft | null): number {
  if (!draft) return 0;
  return ORG_KEYS.filter((k) => draft[k] !== undefined && draft[k] !== base[k]).length;
}

/** 화면에 보일 값 — 최신 정책 위에 고친 칸만 얹는다 */
export const orgView = (base: OrgPolicy, draft: OrgDraft | null): OrgPolicy => ({ finalDict: draft?.finalDict ?? base.finalDict, selfAppr: draft?.selfAppr ?? base.selfAppr });

/** 한 칸 고치기 — 저장값과 같아지면 그 칸을 편집값에서 뺀다. 남은 게 없으면 null */
export function orgEdit(base: OrgPolicy, draft: OrgDraft | null, patch: OrgDraft): OrgDraft | null {
  const next: OrgDraft = { ...(draft ?? {}), ...patch };
  for (const k of ORG_KEYS) if (next[k] === undefined || next[k] === base[k]) delete next[k];
  return Object.keys(next).length ? next : null;
}

/**
 * 409 뒤 최신 정책에 다시 얹기(TP2205-01) — old = 편집을 시작한 판, fresh = 다시 받은 판.
 * 내가 고친 칸만 남긴다. 같은 칸을 다른 사람이 그사이 바꿨으면(old ≠ fresh) 그 칸은 내 편집을 빼고 clash로 알린다 — 최신 값을 보고 다시 고르게.
 */
export function orgRebase(old: OrgPolicy, fresh: OrgPolicy, draft: OrgDraft | null): { draft: OrgDraft | null; clash: string[] } {
  const clash: string[] = [];
  const next: OrgDraft = {};
  for (const k of ORG_KEYS) {
    const v = draft?.[k];
    if (v === undefined || v === old[k]) continue;
    if (fresh[k] !== old[k]) clash.push(ORG_FIELD_NAME[k]);
    else next[k] = v;
  }
  return { draft: Object.keys(next).length ? next : null, clash };
}
