import { ALL_SYSTEMS, type Actor, type ApprovalDoc, type LineStep, type OrgPolicy, type Step, type ViewScope } from '@neodb/domain';
import { APPROVAL_PERMS, permOf, type PermId } from './perms.js';

/**
 * 권한 · 결재 판정 — 목업 assets/app.js의 canUser · canUserAct · lineGaps · canUserSeeDoc을
 * 순수 함수로 옮긴 것. 입력(오늘 날짜 · 정책 · 사용자 목록 · 영역 → 시스템)은 모두 명시적으로 받는다
 * (같은 입력이면 브라우저 · API · 공동 편집 서버가 같은 결과 — 백엔드 구성안 §13.8).
 */
export interface RulesCtx {
  /** 기관 기준 오늘 (YYYY-MM-DD) */
  today: string;
  org: OrgPolicy;
  /** 활성 · 중지 포함 전체 사용자 — 결재 후보 · 위임 계산용 */
  users: readonly Actor[];
  /** 업무 영역 → 시스템 코드 (없으면 null) */
  systemOfArea(area: string): string | null;
}

export interface Target {
  system?: string;
  area?: string;
  doc?: ApprovalDoc;
}

export const viewScopeOf = (u: Actor): ViewScope => u.viewScope ?? (u.kind === 'out' || u.kind === 'aud' ? 'sys' : 'org');

export const expired = (u: Actor, today: string): boolean => !!u.until && u.until < today;

/** 담당 시스템 판정 — 시스템 코드로 비교 ('전체'는 앞으로 등록될 시스템 포함) */
export const inScope = (u: { readonly systems: readonly string[] }, systemCode: string): boolean => u.systems.includes(ALL_SYSTEMS) || u.systems.includes(systemCode);

/** 담당 범위 포함 — agent의 담당 시스템이 owner의 담당 시스템을 모두 포함(owner가 전체 담당이면 agent도 전체 담당) */
export const scopeCovers = (agent: { readonly systems: readonly string[] }, owner: { readonly systems: readonly string[] }): boolean =>
  agent.systems.includes(ALL_SYSTEMS) || (!owner.systems.includes(ALL_SYSTEMS) && owner.systems.every((s) => agent.systems.includes(s)));

/**
 * 위임 대리인 자격(T-P4-201 · D-144 ② 수정 — 조정자 (c)안): 내부 계정 + **대리인의 조회 범위가 원 담당자의 담당 시스템을 덮음**
 * (조회 범위 기관 전체면 통과, 예외로 담당 시스템이면 담당 ⊇ 원 담당자 담당). 같은 결재 역할은 delegation.ts sharesRole · 실행 순간 agentOk가 본다.
 * 담당 시스템 ⊇로 하면 대리인이 원래 자기 자격으로 처리할 수 있어 위임이 아무것도 주지 않으므로, 정보 노출(대리인이 조회 범위 밖 문서를 봄)만 막는다.
 * 등록(delegCandidates · delegationDeny) · 끝(delegationEnd) · 실행 순간(canUserAct · canUserActFor · proxyDeny · actingFor)이 이 함수 하나를 쓴다
 * (되돌리기: 이 함수를 내부 계정만 보게 바꾸면 목업 방식 — 범위 조건 없음).
 */
export const delegAgentFits = (owner: Actor, agent: Actor): boolean =>
  (agent.kind ?? 'in') === 'in' && (viewScopeOf(agent) === 'org' || scopeCovers(agent, owner));

const docSystem = (ctx: RulesCtx, d: ApprovalDoc): string | null => d.sysAt?.code ?? (d.area ? ctx.systemOfArea(d.area) : null);

const targetSystem = (ctx: RulesCtx, t: Target): string | null =>
  t.system ?? (t.area ? ctx.systemOfArea(t.area) : t.doc ? docSystem(ctx, t.doc) : null);

const usable = (u: Actor | undefined, today: string): u is Actor => !!u && u.status !== 'stopped' && !expired(u, today);

/** can(user, permission, target) — 모든 화면 · API가 묻는 단 하나의 질문 */
export function canUser(ctx: RulesCtx, u: Actor | undefined, pid: PermId, t?: Target): boolean {
  if (!usable(u, ctx.today)) return false;
  const p = permOf(pid);
  if (u.pwTemp && APPROVAL_PERMS.includes(pid)) return false;
  const roleOk = p.roles.includes('*') || p.roles.some((r) => r !== '*' && u.roles.includes(r));
  if (!roleOk) return false;
  if (p.scope === 'view') {
    // 모델러만(내려받기): 담당 시스템 안에서만
    if (pid === 'out.export' && t && !u.roles.some((r) => r === 'da' || r === 'owner' || r === 'auditor')) {
      const sk = targetSystem(ctx, t);
      return !!sk && inScope(u, sk);
    }
    if (!t || viewScopeOf(u) === 'org' || t.doc?.type === 'dict') return true;
    const sk = targetSystem(ctx, t);
    return !!sk && inScope(u, sk); // 시스템을 모르면 막는다
  }
  if (p.scope === 'area') {
    if (!t) return true;
    if (t.doc && t.doc.type !== 'model') return false; // 업무 검토는 모델 문서만 (F7-10)
    const ar = t.area ?? t.doc?.area;
    const sk = targetSystem(ctx, t);
    return !!ar && (u.areas ?? []).includes(ar) && !!sk && inScope(u, sk); // 할당 업무 영역 · 담당 시스템 안 (FB-7, F7-04)
  }
  if (p.scope !== 'sys' || !t) return true;
  if (p.adminAll && u.roles.includes('admin')) return true;
  if (t.doc?.type === 'dict') return true; // 사전 신청은 기관 전체
  const sk = targetSystem(ctx, t);
  return !!sk && inScope(u, sk);
}

/**
 * 단계 승인이 아닌 이력 문구 — 취소 · 실패, 그리고 서버 이력 attach_final(‘자기 승인 — 최종 승인 단계 추가’, domain apprActLabel · 목업 903줄).
 * biz_unassigned(‘업무 검토 담당자 없음 — 할당 필요’)는 ‘승인’이 없어 처음부터 걸리지 않는다(T-P2-605a · F-438).
 */
const NOT_STEP_APPROVAL = /취소|실패|단계 추가/;

/** DA 단계의 실제 승인자와 (대리였다면) 원 담당자 */
export function daIds(d: ApprovalDoc): string[] {
  const h = (d.hist ?? []).filter((x) => x.step === 'da' && /승인/.test(x.act) && !NOT_STEP_APPROVAL.test(x.act)).slice(-1)[0];
  return h ? [h.whoId, h.forId].filter((x): x is string => !!x) : [];
}

/** 업무 검토 단계의 실제 승인자와 (대리였다면) 원 담당자 — FB-7 */
export function bizIds(d: ApprovalDoc): string[] {
  const h = (d.hist ?? []).filter((x) => x.step === 'biz' && /승인/.test(x.act) && !NOT_STEP_APPROVAL.test(x.act)).slice(-1)[0];
  return h ? [h.whoId, h.forId].filter((x): x is string => !!x) : [];
}

function actSelf(ctx: RulesCtx, u: Actor, d: ApprovalDoc, step: Step): boolean {
  if (step === 'da') return canUser(ctx, u, 'appr.da', { doc: d }) && (d.req !== u.id || ctx.org.selfAppr !== false);
  if (step === 'biz') return canUser(ctx, u, 'appr.biz', { doc: d }) && d.req !== u.id && !daIds(d).includes(u.id);
  if (step === 'final') return canUser(ctx, u, 'appr.final', { doc: d }) && d.req !== u.id && !daIds(d).includes(u.id) && !bizIds(d).includes(u.id);
  return false;
}

/** 단계 → 대리할 수 있는 같은 역할 */
const STEP_ROLE = { da: 'da', biz: 'biz', final: 'owner' } as const;

export const delegActive = (x: Actor, today: string): boolean =>
  !!x.deleg && x.deleg.from <= today && today <= x.deleg.until && usable(x, today);

/** 지금 이 사람에게 위임한 사람들 */
export const delegatorsOf = (ctx: RulesCtx, u: Actor): Actor[] =>
  ctx.users.filter((x) => x.id !== u.id && delegActive(x, ctx.today) && x.deleg!.to === u.id);

/**
 * 지금 이 사람에게 위임했고 이 사람이 대리 자격(delegAgentFits)을 갖춘 원 담당자들 — 목록 조건(docVisibility) · 상세 · 대리 실행이 같은 자격을 본다(TP4201-R01).
 * 대리인의 조회 범위가 줄어 원 담당자 담당을 못 덮으면 빠진다.
 */
export const fitDelegatorsOf = (ctx: RulesCtx, u: Actor): Actor[] =>
  delegatorsOf(ctx, u).filter((x) => delegAgentFits(x, u));

/** 이 사람이 자기 자격으로(위임 없이) 이 문서의 이 단계를 처리할 수 있는가 — 자기 승인 정책 · 독립성 포함 */
export function canUserActDirect(ctx: RulesCtx, u: Actor | undefined, d: ApprovalDoc, step: Step): boolean {
  return usable(u, ctx.today) && actSelf(ctx, u, d, step);
}

/** 대리인 자신의 조건: 같은 결재 역할 · 임시 비밀번호 아님 · 업무 검토면 그 영역 할당(F7-02) */
function agentOk(ctx: RulesCtx, u: Actor, d: ApprovalDoc, step: Step): boolean {
  const role = (STEP_ROLE as Record<string, 'da' | 'biz' | 'owner' | undefined>)[step];
  if (u.pwTemp || !role || !u.roles.includes(role)) return false;
  return step !== 'biz' || canUser(ctx, u, 'appr.biz', { doc: d });
}

/** 위임한 사람 x(이미 이 사람에게 위임 중)의 직접 자격으로 대리할 수 있는가 — 실행 순간 대리인 자격(내부 · 범위 포함) · 자기 신청 아님 · 최종 단계 독립성 */
const viaDelegator = (ctx: RulesCtx, u: Actor, x: Actor, d: ApprovalDoc, step: Step): boolean =>
  delegAgentFits(x, u) && actSelf(ctx, x, d, step) && d.req !== u.id && (step === 'da' || !daIds(d).includes(u.id)) && (step !== 'final' || !bizIds(d).includes(u.id));

/**
 * 이 사람이 바로 그 원 담당자(origId)의 위임으로 이 단계를 대리할 수 있는가 — 원 담당자가 지금 이 사람에게 위임 중이고
 * 원 담당자 자신이 직접 처리할 수 있어야 한다(원 담당자가 받은 다른 위임 · 대리인 자신의 직접 자격은 세지 않는다 — TP3004-R1-01 · 29 R-08).
 */
export function canUserActFor(ctx: RulesCtx, u: Actor | undefined, origId: string, d: ApprovalDoc, step: Step): boolean {
  if (!usable(u, ctx.today) || !agentOk(ctx, u, d, step)) return false;
  const orig = delegatorsOf(ctx, u).find((x) => x.id === origId);
  return !!orig && viaDelegator(ctx, u, orig, d, step);
}

/** 이 사람이 이 문서의 이 단계를 처리할 수 있는가 — 자기 승인 정책 · 위임 · 독립성 포함 (29 R-02 · R-06 · R-08) */
export function canUserAct(ctx: RulesCtx, u: Actor | undefined, d: ApprovalDoc, step: Step): boolean {
  if (!usable(u, ctx.today)) return false;
  if (actSelf(ctx, u, d, step)) return true;
  // 대리: 같은 결재 역할 · 임시 비밀번호 아님 · 자기 신청 아님 · 최종 단계 독립성
  if (!agentOk(ctx, u, d, step)) return false;
  return delegatorsOf(ctx, u).some((x) => viaDelegator(ctx, u, x, d, step));
}

/** 대리 실행 순간 거절 이유(T-P4-201 · BH-approvals-111) — domain PROXY_DENY와 같은 값(worktree 접합 때문에 여기 한 번 더 — 시험이 같은지 본다) */
export const PROXY_DENY_R = ['not_delegated', 'agent_role', 'own_request', 'orig_cannot', 'independence'] as const;
export type ProxyDenyR = (typeof PROXY_DENY_R)[number];

/**
 * 원 담당자(origId)의 위임으로 이 단계를 대리할 수 없는 이유 — 되면 null(= canUserActFor 참). 서버는 대리 승인 · 반려 직전(같은 트랜잭션)에 이것으로 오류를 가른다.
 * 순서: 대리인 자신(사용 가능 · 같은 결재 역할 · 임시 비밀번호 아님) → 지금 위임 중인가(재위임 · 기간 끝 = not_delegated) → 자기 신청 → 원 담당자 자격 → 독립성.
 */
export function proxyDeny(ctx: RulesCtx, u: Actor | undefined, origId: string, d: ApprovalDoc, step: Step): ProxyDenyR | null {
  if (canUserActFor(ctx, u, origId, d, step)) return null;
  if (!usable(u, ctx.today) || !agentOk(ctx, u, d, step)) return 'agent_role';
  const orig = delegatorsOf(ctx, u).find((x) => x.id === origId);
  if (!orig) return 'not_delegated';
  if (!delegAgentFits(orig, u)) return 'agent_role'; // 외주로 바뀜 · 담당이 줄어 원 담당자 범위를 못 덮음(TP4201-03)
  if (d.req === u.id) return 'own_request';
  if (!actSelf(ctx, orig, d, step)) return 'orig_cannot';
  return 'independence';
}

/** 대리로 처리하면 원 담당자, 직접이면 null */
export function actingFor(ctx: RulesCtx, u: Actor, d: ApprovalDoc, step: Step): Actor | null {
  if (actSelf(ctx, u, d, step)) return null;
  if (!canUserAct(ctx, u, d, step)) return null;
  return delegatorsOf(ctx, u).find((x) => viaDelegator(ctx, u, x, d, step)) ?? null;
}

export const approversFor = (ctx: RulesCtx, d: ApprovalDoc, step: Step): Actor[] =>
  ctx.users.filter((u) => usable(u, ctx.today) && canUserAct(ctx, u, d, step));

/** 결재선 — 사전은 기관 설정, 모델은 시스템 설정(최종 승인 사용). 모델은 그 영역에 업무 담당자가 할당돼 있으면 업무 검토 단계(FB-7) */
export function lineFor(ctx: RulesCtx, type: ApprovalDoc['type'], area?: string): LineStep[] {
  const fin = type === 'model' ? ctx.org.finalModel[(area && ctx.systemOfArea(area)) || ''] !== false : ctx.org.finalDict;
  const biz = type === 'model' && !!area && ctx.users.some((u) => usable(u, ctx.today) && !u.pwTemp && canUser(ctx, u, 'appr.biz', { area })); // 지금 결재할 수 있는 할당자 (F7-08)
  return ['da', ...(biz ? (['biz'] as const) : []), ...(fin ? (['final'] as const) : [])];
}

/** 결재선 다음 단계 */
export function nextStep(d: ApprovalDoc): Step {
  const L = d.line ?? ['da', 'final'];
  const i = L.indexOf(d.step as LineStep);
  return i >= 0 && i < L.length - 1 ? L[i + 1]! : 'done';
}

/**
 * 처리할 사람이 없는 단계 — 단계별 머릿수가 아니라 실제 DA → 최종 조합으로 본다.
 * 한 사람이 두 단계를 채울 수 없고, 자기 승인은 최종 승인자가 있어야 한다.
 */
export function lineGaps(ctx: RulesCtx, d: Omit<ApprovalDoc, 'id' | 'step'> & { id?: string }): LineStep[] {
  const line = d.line ?? lineFor(ctx, d.type, d.area);
  const d0: ApprovalDoc = { id: d.id ?? '_new', step: 'da', ...d, hist: [] };
  const das = approversFor(ctx, d0, 'da');
  if (!das.length) return [...line];
  const needFinal = (c: Actor) => line.includes('final') || c.id === d.req;
  // DA → 업무 검토 → 최종을 서로 다른 사람이 끝까지 처리할 수 있는 조합이 있어야 한다 (FB-7, F7-07)
  const bizOf = (c: Actor): Array<Actor | null> =>
    line.includes('biz') ? approversFor(ctx, { ...d0, step: 'biz', hist: [{ step: 'da', act: 'DA 승인', whoId: c.id }] }, 'biz').filter((b) => b.id !== d.req && b.id !== c.id) : [null];
  const finOK = (c: Actor, b: Actor | null): boolean =>
    approversFor(ctx, { ...d0, line: line.includes('final') ? line : [...line, 'final'], hist: [{ step: 'da', act: 'DA 승인', whoId: c.id }, ...(b ? [{ step: 'biz' as const, act: '업무 검토 승인', whoId: b.id }] : [])] }, 'final').some((f) => f.id !== d.req && f.id !== c.id && (!b || f.id !== b.id));
  const ok = das.some((c) => bizOf(c).some((b) => !needFinal(c) || finOK(c, b)));
  if (ok) return [];
  return line.includes('biz') && !das.some((c) => bizOf(c).length) ? ['biz'] : ['final'];
}

export const inReview = (d: ApprovalDoc): boolean => d.step === 'da' || d.step === 'biz' || d.step === 'final';

/** 결재선 위의 사람인가 (지금 처리할 수 있거나 이미 처리했거나) */
export function onLine(ctx: RulesCtx, u: Actor, d: ApprovalDoc): boolean {
  if (u.status === 'stopped') return false;
  if (inReview(d) && canUserAct(ctx, u, d, d.step)) return true;
  if (canUser(ctx, u, 'appr.da', { doc: d })) return true;
  if ((d.line ?? ['da', 'final']).includes('final') && canUser(ctx, u, 'appr.final', { doc: d })) return true;
  if ((d.line ?? []).includes('biz') && canUser(ctx, u, 'appr.biz', { doc: d })) return true;
  return (d.hist ?? []).some((h) => h.whoId === u.id);
}

/** 결재 문서 열람 — 결재 중 = 신청자 · 결재선만, 끝난 문서 = 조회 범위 안 결재 역할 · 참조자 · 참여자 */
export function canUserSeeDoc(ctx: RulesCtx, u: Actor | undefined, d: ApprovalDoc): boolean {
  if (!u || !usable(u, ctx.today)) return false;
  if (d.req === u.id) return true;
  if (inReview(d)) return onLine(ctx, u, d);
  return canUser(ctx, u, 'appr.viewall', { doc: d }) || (d.cc ?? []).includes(u.id) || onLine(ctx, u, d);
}
