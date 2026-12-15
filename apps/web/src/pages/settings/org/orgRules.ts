/**
 * 설정 › 기관 탭 › 결재(SC-40 — T-P2-205 최소분) 순수 함수 — 목업 settings.html 62 ~ 84줄 · 275줄(fdT) · 437줄(drawLast).
 * 결재 정책 = approvalsGetPolicy / approvalsUpdatePolicy(finalDict · selfAppr · ver). 결재선 템플릿 · 운영 목표 · 확인 대기 띠 · 느슨해지는 변경 확인 요청은 P4.
 */
import type { ApprovalPolicy } from '@neodb/api-client';
import { OPS_GOAL_DEFAULT, OPS_GOAL_FIELDS, opsGoalAuditWhy, opsGoalError, type OpsGoalField } from '@neodb/domain';
import { savedToastText } from '../system/sysRules';

/** 운영 목표 칸 id(목업 org-goal · org-sla) — 기관 탭 칸 · 시스템 탭 저장 전 검사(첫 오류 칸 이동)가 같이 쓴다 */
export const GOAL_INPUT_ID: Readonly<Record<OpsGoalField, string>> = { goalPct: 'org-goal', slaDays: 'org-sla' };
/**
 * 기관 탭 편집값 중 범위 밖 · 형식 틀린 운영 목표 칸(목업 saveAll R-01 — 어느 탭에서 저장하든 모든 값을 먼저 검사한다, BH-settings-029 · TP5005-03).
 * 고치지 않은 칸은 저장값(서버가 검사한 값)이라 보지 않는다
 */
export const orgGoalBad = (draft: OrgDraft | null): OpsGoalField[] => OPS_GOAL_FIELDS.filter((k) => draft?.[k] !== undefined && opsGoalError(k, draft[k]!) !== null);
/** 운영 목표 변경 문장(orgChanges)인가 */
const isGoalChange = (c: string) => c.startsWith('운영 목표:');
/**
 * 기관 탭 저장 알림 — 운영 목표는 저장 즉시 진행 중 문서에도 적용(D-144 ⑥ · OpsGoalUpdate 계약 — 목업 ‘다음 신청부터’와 다름, TP5005-02),
 * 결재선 · 자기 승인 등은 다음 신청부터(savedToastText)
 */
export function orgSavedToastText(changes: readonly string[], tabs: readonly string[]): string {
  if (!changes.some(isGoalChange)) return savedToastText(changes, tabs);
  const when = changes.every(isGoalChange) ? '진행 중인 결재에도 바로 적용되고' : '운영 목표는 진행 중인 결재에도 바로, 나머지는 다음 신청부터 적용되고';
  return `저장했습니다 — ${changes.join(' · ')}. ${when} 감사 로그에 남았습니다`;
}

/**
 * 편집값 — 사용자가 고친 칸만 든다(고치지 않은 칸은 늘 서버의 최신 정책을 따른다 — TP2205-01).
 * 운영 목표(goalPct · slaDays — T-P5-005 · 목업 86 ~ 88줄)는 입력 글자 그대로 든다(자동으로 고치지 않는다 — 검사 · 저장 때 숫자로)
 */
export type OrgDraft = Partial<Pick<ApprovalPolicy, 'finalDict' | 'selfAppr'>> & Partial<Record<OpsGoalField, string>>;
/** 저장된 정책 중 이 탭이 쓰는 칸 — 운영 목표가 없던 판은 기본값(OPS_GOAL_DEFAULT) */
export type OrgPolicy = Pick<ApprovalPolicy, 'finalDict' | 'selfAppr'> & Partial<Record<OpsGoalField, number>>;
/** 운영 목표 칸 이름(재적용 충돌 안내) */
export const GOAL_FIELD_NAME: Readonly<Record<OpsGoalField, string>> = { goalPct: '목표 준수율', slaDays: '결재 기한' };
/** 저장된 운영 목표 값(없으면 기본값) */
export const goalOf = (p: OrgPolicy, k: OpsGoalField): number => p[k] ?? OPS_GOAL_DEFAULT[k];
/** 화면에 보일 운영 목표 칸 글자 — 편집값이 있으면 그 글자, 없으면 저장값 */
export const goalView = (base: OrgPolicy, draft: OrgDraft | null): Record<OpsGoalField, string> => ({
  goalPct: draft?.goalPct ?? String(goalOf(base, 'goalPct')),
  slaDays: draft?.slaDays ?? String(goalOf(base, 'slaDays')),
});
/** 운영 목표 편집값 중 저장값과 다른 칸(숫자로 — 검사를 지난 뒤에만 부른다) */
export function goalBody(base: OrgPolicy, draft: OrgDraft | null): Partial<Record<OpsGoalField, number>> {
  const out: Partial<Record<OpsGoalField, number>> = {};
  for (const k of OPS_GOAL_FIELDS) if (draft?.[k] !== undefined && Number(draft[k]!.trim()) !== goalOf(base, k)) out[k] = Number(draft[k]!.trim());
  return out;
}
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
/** 기관 정책 행의 감사 대상(시스템 탭의 ‘설정 변경 — 결재선’은 대상이 시스템이라 빠진다) */
export const ORG_AUDIT_TARGET = '기관·시스템 설정';
/** 마지막 변경 행 이름(목업 data-last) */
export type LastRow = '결재선' | '자기 승인' | '운영 목표';
type AuditLite = { at: string; act: string; target: string; actor: { id: string | null; name: string | null } };
/**
 * 마지막 변경 — 그 행의 최신 감사(행 이름이 든 act · 대상 ‘기관·시스템 설정’)의 사람 · 날짜(목업 settings.html 436 · BH-settings-024).
 * items = 최신이 앞. 없으면 빈 글
 */
export function rowLastText(items: readonly AuditLite[] | undefined, row: LastRow): string {
  return lastText(items?.find((x) => isRowAudit(x, row)) ?? null);
}
/** 그 행의 감사 — act가 정확히 ‘설정 변경 — 행 이름’이고 대상이 기관 정책(시스템 탭 · 운영 목표 등 다른 행은 빠진다 — TP4G6S7-03) */
export const isRowAudit = (x: Pick<AuditLite, 'act' | 'target'>, row: LastRow) => x.act === `설정 변경 — ${row}` && x.target === ORG_AUDIT_TARGET;
/** 마지막 변경을 찾을 때 따라가는 감사 목록 페이지 수 상한(TP4G6S7-03) — 넘으면 틀린 이름 · 날짜 대신 LAST_UNKNOWN */
export const LAST_PAGE_MAX = 10;
export const LAST_UNKNOWN = '마지막 변경: 확인할 수 없음(감사 로그에서 찾기)';
/** found = 최신 한 건 · null(기록 없음) · 'unknown'(상한까지 못 찾음) */
export type RowLast = AuditLite | null | 'unknown';
/**
 * 그 행의 최신 감사 한 건 — 감사 목록(최신이 앞)을 nextCursor로 따라가며 act · 대상이 정확히 맞는 첫 건을 찾는다(TP4G6S7-03 — 첫 페이지에 기대지 않는다).
 * 서버 검색(q)은 부분 일치라 시스템 탭 결재선 감사 등이 앞 페이지를 채울 수 있다. maxPages까지 못 찾고 더 있으면 'unknown', 끝까지 없으면 null
 */
export async function findRowLast(page: (cursor: string | null) => Promise<{ items: readonly AuditLite[]; nextCursor: string | null }>, row: LastRow, maxPages = LAST_PAGE_MAX): Promise<RowLast> {
  let cursor: string | null = null;
  for (let i = 0; i < maxPages; i += 1) {
    const r = await page(cursor);
    const hit = r.items.find((x) => isRowAudit(x, row));
    if (hit) return hit;
    if (!r.nextCursor) return null;
    cursor = r.nextCursor;
  }
  return 'unknown';
}
/** 찾은 결과 → 행 옆 글(없으면 빈 글 · 상한이면 LAST_UNKNOWN) */
export function lastText(a: RowLast | undefined): string {
  if (a === 'unknown') return LAST_UNKNOWN;
  if (!a) return '';
  const d = new Date(a.at);
  const ymd = Number.isNaN(d.getTime()) ? a.at.slice(0, 10) : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  return `마지막 변경: ${a.actor.name ?? a.actor.id ?? '—'} · ${ymd}`;
}

/** 저장한 결재 정책 변경 문장(목업 settings.html 493 ~ 495줄 — ‘자기 승인: 허용 → 비허용’ · ‘결재선: 사전 최종 승인 켬’) */
export function orgChanges(before: OrgPolicy, after: OrgPolicy): string[] {
  const out: string[] = [];
  const yn = (on: boolean) => (on ? '허용' : '비허용');
  // 운영 목표가 맨 앞(목업 511줄 changes 순서 — 운영 목표 · 자기 승인 · 결재선), 문장 = 감사 사유와 같은 domain opsGoalAuditWhy
  const goal = opsGoalAuditWhy({ goalPct: goalOf(before, 'goalPct'), slaDays: goalOf(before, 'slaDays') }, { goalPct: goalOf(after, 'goalPct'), slaDays: goalOf(after, 'slaDays') });
  if (goal) out.push(goal);
  if (before.selfAppr !== after.selfAppr) out.push(`자기 승인: ${yn(before.selfAppr)} → ${yn(after.selfAppr)}`);
  if (before.finalDict !== after.finalDict) out.push(`결재선: 사전 최종 승인 ${after.finalDict ? '켬' : '끔'}`);
  return out;
}

/** 운영 목표 칸이 저장값과 다른가(입력 글자 그대로 비교 — ‘095’도 바뀜으로 센다) */
const goalDirty = (base: OrgPolicy, draft: OrgDraft, k: OpsGoalField) => draft[k] !== undefined && draft[k] !== String(goalOf(base, k));

/** 저장하지 않은 변경 수 — draft null = 편집 없음 */
export function orgDirtyN(base: OrgPolicy, draft: OrgDraft | null): number {
  if (!draft) return 0;
  return ORG_KEYS.filter((k) => draft[k] !== undefined && draft[k] !== base[k]).length + OPS_GOAL_FIELDS.filter((k) => goalDirty(base, draft, k)).length;
}

/** 화면에 보일 값 — 최신 정책 위에 고친 칸만 얹는다 */
export const orgView = (base: OrgPolicy, draft: OrgDraft | null): OrgPolicy => ({ finalDict: draft?.finalDict ?? base.finalDict, selfAppr: draft?.selfAppr ?? base.selfAppr });

/** 한 칸 고치기 — 저장값과 같아지면 그 칸을 편집값에서 뺀다. 남은 게 없으면 null */
export function orgEdit(base: OrgPolicy, draft: OrgDraft | null, patch: OrgDraft): OrgDraft | null {
  const next: OrgDraft = { ...(draft ?? {}), ...patch };
  for (const k of ORG_KEYS) if (next[k] === undefined || next[k] === base[k]) delete next[k];
  for (const k of OPS_GOAL_FIELDS) if (!goalDirty(base, next, k)) delete next[k];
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
  for (const k of OPS_GOAL_FIELDS) {
    const v = draft?.[k];
    if (v === undefined || v === String(goalOf(old, k))) continue;
    if (goalOf(fresh, k) !== goalOf(old, k)) clash.push(GOAL_FIELD_NAME[k]);
    else next[k] = v;
  }
  return { draft: Object.keys(next).length ? next : null, clash };
}

/* ---------- T-P4-103 — 느슨해지는 변경 → 기관 담당자 확인 요청(R-01 · 목업 settings.html 478 ~ 506줄) ---------- */
/** 확인 요청 사유 창 제목 · 안내 · 결과 문구(목업 그대로) */
export const LOOSE_TITLE = '결재 정책 — 기관 담당자 확인 요청';
/** D-132 ③ — 취소하면 나머지(기관 정보 · 조이는 정책)도 저장하지 않고 저장 바에 남긴다(목업은 나머지를 먼저 저장 — 계약이 사유를 필수로 받음, TP4103-01) */
export const looseHint = (what: string) => `${what} — 결재 통제가 느슨해지는 변경이라 기관 담당자가 확인한 뒤 적용됩니다. 나머지 변경도 이 사유로 함께 저장합니다 — 취소하면 아무것도 저장하지 않고 저장 바에 남깁니다.`;
export const LOOSE_CANCELED = '확인 요청을 만들지 않았습니다 — 느슨해지는 변경은 적용되지 않았습니다';
/** 사유 창 취소 문구 — rest = 저장 바에 남은 나머지 변경 수 */
export const looseCanceledText = (rest: number) => (rest ? `${LOOSE_CANCELED}. 나머지 변경 ${rest}건도 저장하지 않았습니다 — 저장 바에 남아 있습니다` : LOOSE_CANCELED);
/** 은/는 — 마지막 글자에 받침이 있으면 ‘은’ */
const eunNeun = (w: string): string => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 ? '은' : '는';
};
const savedHead = (saved: readonly string[], failed: string) => {
  const s = saved.join(' · ');
  return `${s}${eunNeun(s)} 저장했습니다 — ${failed}${eunNeun(failed)} 저장하지 않았습니다(이유는 다음 알림).`;
};
/**
 * 저장 순서(메일 알림 → 기관 정보 → 결재 정책) 중 한 단계가 실패했을 때 — 실제로 저장된 항목 · 저장 안 된 항목 · 저장 바에 남은 변경을 나눠 알린다.
 * 이유는 뒤따르는 알림(TP4103-01 · TP4304-02). left = 저장 바에 남은 변경 항목
 */
export const partialSavedText = (saved: readonly string[], failed: string, left: readonly string[]) => `${savedHead(saved, failed)} ${left.join(' · ')} 변경은 저장 바에 남아 있습니다`;
/** 기관 정보는 저장됐고 결재 정책 저장이 실패했을 때(TP4103-01) */
export const PARTIAL_INFO_SAVED = partialSavedText(['기관 정보'], '결재 정책', ['결재 정책']);
/** 409 no_confirmer — 느슨해지는 변경은 편집값에서 뺐다. rest = 저장 바에 실제로 남은 결재 정책 변경 수(TP4103-R01). saved = 먼저 저장된 항목 */
export const partialInfoLooseDroppedText = (rest: number, saved: readonly string[] = ['기관 정보']) =>
  `${savedHead(saved, '결재 정책')} ${rest ? `느슨해지는 변경은 확인할 기관 담당자가 없어 뺐고, 나머지 결재 정책 변경 ${rest}건은 저장 바에 남아 있습니다` : '느슨해지는 변경은 확인할 기관 담당자가 없어 뺐습니다 — 저장 바에 남은 변경은 없습니다'}`;
export const NO_CONFIRMER = '최종 승인 끄기 · 자기 승인 허용은 기관 담당자 확인이 필요한데, 확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다';
export const looseMadeText = (days: number) => `기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(${days}일 안)`;
export const AR_WAIT_NOTE = '지금 적용 중인 값은 그대로입니다. 확인되면 적용되고, 7일 안에 확인이 없으면 자동 취소됩니다.';
export const AR_GONE = '요청이 이미 처리됐거나 취소됐습니다';
export const AR_NOT_REQUESTER = '신청한 사람만 요청을 취소할 수 있습니다';
export const arWithdrawnText = (no: string) => `${no} 확인 요청을 취소했습니다`;

/** 느슨해지는 칸 — 저장된 정책(base) → 보낼 값(view). 사전 최종 승인 끄기 · 자기 승인 허용(모델 확정 최종 승인은 시스템 탭) */
export function looseOf(base: OrgPolicy, view: OrgPolicy): { keys: Array<'finalDict' | 'selfAppr'>; what: string } {
  const keys: Array<'finalDict' | 'selfAppr'> = [];
  if (base.finalDict && !view.finalDict) keys.push('finalDict');
  if (!base.selfAppr && view.selfAppr) keys.push('selfAppr');
  const what = [keys.includes('finalDict') ? '사전 신청 최종 승인 끔' : '', keys.includes('selfAppr') ? '자기 승인 허용' : ''].filter(Boolean).join(' · ');
  return { keys, what };
}

/** 편집값에서 느슨해지는 칸을 뺀다(폼은 적용 중 값으로) — 남은 게 없으면 null */
export function dropLoose(draft: OrgDraft | null, keys: ReadonlyArray<'finalDict' | 'selfAppr'>): OrgDraft | null {
  if (!draft) return null;
  const next: OrgDraft = { ...draft };
  for (const k of keys) delete next[k];
  return Object.keys(next).length ? next : null;
}

/** 확인할 기관 담당자(나 말고 · 사용 중 · 임시 비밀번호 아님)가 있는가 — 사용자 목록을 못 받으면 null(서버가 409 no_confirmer로 판정) */
export function hasConfirmer(users: ReadonlyArray<{ id: string; roles: readonly string[]; status: string; pwTemp?: boolean }> | undefined, me: string): boolean | null {
  if (!users) return null;
  return users.some((u) => u.id !== me && u.roles.includes('owner') && u.status === 'active' && !u.pwTemp);
}

/** 확인 요청 기한까지 남은 날(목업 ‘7일 안’) — 못 읽으면 기본 7 */
export function daysUntil(until: string, now: Date): number {
  const t = Date.parse(until);
  if (Number.isNaN(t)) return 7;
  return Math.max(1, Math.round((t - now.getTime()) / 86_400_000));
}

const p2b = (n: number) => String(n).padStart(2, '0');
/** 확인 대기 띠 한 줄 — ‘기관 담당자 확인 대기 · AR-…’ + ‘(제목) · 일시 신청자’ */
export function arBanText(r: { no: string; title: string; createdAt: string; requesterName: string }): { head: string; sub: string } {
  const d = new Date(r.createdAt);
  const at = Number.isNaN(d.getTime()) ? r.createdAt : `${d.getFullYear()}-${p2b(d.getMonth() + 1)}-${p2b(d.getDate())} ${p2b(d.getHours())}:${p2b(d.getMinutes())}`;
  return { head: `기관 담당자 확인 대기 · ${r.no}`, sub: `${r.title} · ${at} ${r.requesterName}` };
}

/* ---------- 기관 정보(SC-40 · F-779) ---------- */
export type InfoDraft = Partial<{ name: string; dictName: string }>;
export const INFO_FIELD_NAME = { name: '기관명', dictName: '기관 사전 이름' } as const;
export const infoView = (base: { name: string; dictName: string }, d: InfoDraft | null) => ({ name: d?.name ?? base.name, dictName: d?.dictName ?? base.dictName });
export function infoEdit(base: { name: string; dictName: string }, d: InfoDraft | null, patch: InfoDraft): InfoDraft | null {
  const next: InfoDraft = { ...(d ?? {}), ...patch };
  for (const k of ['name', 'dictName'] as const) if (next[k] === undefined || next[k] === base[k]) delete next[k];
  return Object.keys(next).length ? next : null;
}
