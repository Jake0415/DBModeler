/**
 * 결재 위임 계약(T-P4-201 · 29 R-08 · iam.delegations — 0038). 기준: 목업 app.js 154 ~ 162줄(delegActive · delegFor · canUserAct · delegCandidates) ·
 * mypage.html 297 ~ 311줄(결재 위임 행) · approvals.html 905 · 940줄(이력 ‘(대리 — 원 담당자)’).
 * 판정(위임할 수 있나 · 후보 · 등록 거절 · 끝 · 실행 순간 대리 거절)은 @neodb/rules delegation.ts — 여기는 값 목록 · 모양 · 문구 · 입력 검사.
 *
 * 대리인이 얻는 범위: **원 담당자가 지금 직접 처리할 수 있는 차례**(원 담당자의 역할 · 담당 시스템 · 자기 승인 정책 · 독립성)뿐이다.
 * 대리인은 같은 결재 역할이 있어야 하고(업무 검토는 그 영역 할당도), 내부 계정이고 조회 범위가 원 담당자의 담당 시스템을 덮어야 한다(D-144 ② 수정 (c) — 등록 · 후보 · 끝 · 실행 순간 모두
 * rules delegAgentFits). 자기 신청 · 자기가 앞 단계를 승인한 문서는 대리할 수 없다.
 * 재위임은 없다 — 대리인이 다시 위임해도 그 사람은 원 담당자의 차례를 받지 못한다(받은 위임은 넘어가지 않음).
 */
import type { Role } from './index.js';

/** 위임할 수 있는 사람의 역할(목업 mypage 299줄 approver — 이 역할이 없으면 ‘결재 위임’ 행을 숨긴다, BH-mypage-023) */
export const DELEG_OWNER_ROLES = ['da', 'owner'] as const satisfies readonly Role[];
/** 대리인 후보 — 내 이 역할 중 하나를 같이 가진 사람(목업 delegCandidates) */
export const DELEG_SHARED_ROLES = ['da', 'biz', 'owner'] as const satisfies readonly Role[];

/**
 * 위임 등록 거절 이유(rules delegationDeny — 이 순서로 본다). 서버는 not_approver = 403 FORBIDDEN, 나머지 = 409 CONFLICT_STATE detail { reason }
 * (bad_period는 입력 검사에서 먼저 400으로 막히고, 판정에 남는 것은 날짜 꼴이 맞는데 순서가 틀린 경우뿐).
 */
export const DELEG_DENY = ['not_approver', 'bad_period', 'self', 'not_candidate', 'mutual'] as const;
export type DelegDeny = (typeof DELEG_DENY)[number];
export const DELEG_DENY_TEXT: Record<DelegDeny, string> = {
  not_approver: '결재 위임은 DA · 기관 담당자만 할 수 있습니다',
  bad_period: '대리인 · 시작일 · 종료일(시작일 뒤)을 고르세요',
  self: '자기 자신에게는 위임할 수 없습니다',
  not_candidate: '그 사람은 지금 대리인이 될 수 없습니다(역할 · 상태가 바뀜)',
  mutual: '그 사람이 이미 나에게 위임 중입니다 — 서로 위임할 수 없습니다',
};
/** 후보가 없을 때(BH-mypage-025) */
export const DELEG_NO_CANDIDATE = '같은 결재 역할을 가진 다른 사용자가 없습니다 — Admin에게 역할 부여를 요청하세요.';

/**
 * 위임이 끝난 까닭(iam.delegations.end_kind) — self = 본인이 [위임 종료], period = 기간 끝(worker iam.delegations_end),
 * replaced = 새 위임 저장으로 바뀜(사람마다 열린 위임은 하나), invalid = 위임한 사람 · 대리인이 자격을 잃음(rules delegationEnd — worker)
 */
export const DELEG_END_KINDS = ['self', 'period', 'replaced', 'invalid'] as const;
export type DelegEndKind = (typeof DELEG_END_KINDS)[number];

/** 감사 이름(목업 mypage 309 · 310줄) — 대상 ‘원 담당자 → 대리인’, 사유 ‘시작 ~ 끝’ */
export const DELEG_AUDIT_ACTS = { set: '결재 위임', end: '결재 위임 끝' } as const;

/** 대리인에게 가는 공지 알림(목업 309줄 pushNotif) */
export const delegNotice = (ownerName: string, from: string, until: string): { t: string; m: string } => ({
  t: `결재 위임 — ${ownerName}`,
  m: `${from} ~ ${until} · 이 기간에 ${ownerName}님 차례의 결재를 대신 처리합니다(본인 신청은 제외)`,
});
/** 저장 토스트(목업 309줄) */
export const delegSavedToast = (agentName: string, from: string, until: string): string => `${agentName}님에게 ${from} ~ ${until} 결재를 위임했습니다 · 이력에 ‘대리’로 남습니다`;
export const DELEG_ENDED_TOAST = '위임을 끝냈습니다';

/** 상태 줄 배지 — 기간 안 = 위임 중, 시작 전 = 예약(목업 303줄) */
export type DelegState = 'active' | 'scheduled';
export const DELEG_STATE_LABEL: Record<DelegState, string> = { active: '위임 중', scheduled: '예약' };
export const delegState = (d: { from: string; until: string }, today: string): DelegState => (d.from <= today ? 'active' : 'scheduled');

/** 내 위임 한 건(API 응답 — iam-me.openapi.json MyDelegation) */
export interface MyDelegation {
  id: string;
  to: string;
  toName: string;
  from: string;
  until: string;
  state: DelegState;
  createdAt: string;
  rev: number;
}

/** 위임 저장 본문 */
export interface DelegationBody { to: string; from: string; until: string }
type DFail = { ok: false; field?: string; code: 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_FORMAT' | 'VALIDATION_MALFORMED'; message: string };
export type DelegParsed<T> = { ok: true; value: T } | DFail;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** YYYY-MM-DD이고 실제 있는 날짜 — 달력에 없는 월 · 일(2026-13-01 · 2026-02-30)은 false(Invalid Date를 toISOString 하지 않는다 — TP4201-02) */
export const isYmd = (v: unknown): v is string => {
  if (typeof v !== 'string' || !YMD.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
};
const DMAL: DFail = { ok: false, code: 'VALIDATION_MALFORMED', message: '요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새로고침한 뒤 다시 시도하세요' };

export function parseDelegationBody(body: unknown): DelegParsed<DelegationBody> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return DMAL;
  const o = body as Record<string, unknown>;
  if (!Object.keys(o).every((k) => ['to', 'from', 'until'].includes(k))) return DMAL;
  if (typeof o.to !== 'string' || !o.to.trim()) return { ok: false, field: 'to', code: 'VALIDATION_REQUIRED_INPUT', message: DELEG_DENY_TEXT.bad_period };
  for (const f of ['from', 'until'] as const) {
    if (o[f] === undefined || o[f] === '') return { ok: false, field: f, code: 'VALIDATION_REQUIRED_INPUT', message: DELEG_DENY_TEXT.bad_period };
    if (!isYmd(o[f])) return { ok: false, field: f, code: 'VALIDATION_FORMAT', message: DELEG_DENY_TEXT.bad_period };
  }
  const v = { to: o.to.trim(), from: o.from as string, until: o.until as string };
  if (v.until < v.from) return { ok: false, field: 'until', code: 'VALIDATION_FORMAT', message: DELEG_DENY_TEXT.bad_period };
  return { ok: true, value: v };
}

/**
 * 대리 처리 실행 순간 거절 이유(rules proxyDeny — 결재함 ‘실행 순간 위임 바뀜’ 오류, BH-approvals-111). 서버는 403 FORBIDDEN_STALE_PERMISSION 또는
 * 결재 판정 오류(APPR_DENY_ERROR)에 detail { reason }로 싣는다(202가 정한다).
 *   not_delegated 원 담당자가 지금 이 사람에게 위임 중이 아님(기간 끝 · 끝냄 · 바뀜 · 재위임)
 *   agent_role    대리인이 같은 결재 역할이 없음 · 임시 비밀번호 · 업무 검토 영역 할당 없음 · 외주로 바뀜 · 조회 범위가 원 담당자 담당을 못 덮음(TP4201-03)
 *   own_request   대리인 자신의 신청
 *   orig_cannot   원 담당자가 직접 처리할 수 없는 문서(범위 밖 · 단계 · 자기 승인 정책)
 *   independence  최종 · 업무 검토 단계 독립성 — 대리인이 앞 단계를 승인함
 */
export const PROXY_DENY = ['not_delegated', 'agent_role', 'own_request', 'orig_cannot', 'independence'] as const;
export type ProxyDeny = (typeof PROXY_DENY)[number];
export const PROXY_DENY_TEXT: Record<ProxyDeny, string> = {
  not_delegated: '위임이 끝났거나 바뀌었습니다 — 원 담당자의 차례를 더 이상 대리할 수 없습니다',
  agent_role: '대리하려면 원 담당자와 같은 결재 역할 · 조회 범위가 있는 내부 계정이어야 합니다(임시 비밀번호면 비밀번호를 먼저 바꾸세요)',
  own_request: '자기가 신청한 문서는 대리로 승인할 수 없습니다',
  orig_cannot: '원 담당자가 처리할 수 있는 문서가 아닙니다 — 범위 · 단계가 바뀌었습니다',
  independence: '앞 단계를 승인한 사람은 이 단계를 대리할 수 없습니다',
};

/** 결재 이력 ‘대리(원 담당자)’ 표기 — 처리 문구 뒤에 붙인다(목업 approvals.html 905 · 940줄, BH-approvals-089 · 124). 원 담당자가 없으면 빈 글자 */
export const apprProxySuffix = (forName: string | null | undefined): string => (forName ? ` (대리 — ${forName})` : '');
