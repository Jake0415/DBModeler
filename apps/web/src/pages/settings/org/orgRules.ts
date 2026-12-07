/**
 * 설정 › 기관 탭 › 결재(SC-40 — T-P2-205 최소분) 순수 함수 — 목업 settings.html 62 ~ 84줄 · 275줄(fdT) · 437줄(drawLast).
 * 결재 정책 = approvalsGetPolicy / approvalsUpdatePolicy(finalDict · selfAppr · ver). 결재선 템플릿 · 운영 목표 · 확인 대기 띠 · 느슨해지는 변경 확인 요청은 P4.
 */
import type { ApprovalPolicy } from '@neodb/api-client';

export type OrgDraft = Pick<ApprovalPolicy, 'finalDict' | 'selfAppr'>;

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

/** 저장하지 않은 변경 수 — draft null = 편집 없음 */
export function orgDirtyN(base: OrgDraft, draft: OrgDraft | null): number {
  if (!draft) return 0;
  return Number(draft.finalDict !== base.finalDict) + Number(draft.selfAppr !== base.selfAppr);
}
