import { ALL_SYSTEMS, DEFAULT_APPROVAL_POLICY, type Actor, type ApprovalDoc, type ApprovalPolicy, type DocType, type LineStep, type OrgPolicy, type Step } from '@neodb/domain';
import { bizIds, daIds, expired, fitDelegatorsOf, viewScopeOf, type RulesCtx } from './access.js';
import { permOf, type PermId } from './perms.js';

/**
 * 결재 문서 열람 범위(T-P2-201, 설계 §13.2 · §5.2) — canUserSeeDoc(문서 하나)과 같은 답을 내는, SQL로 내릴 수 있는 조건 묶음.
 * 목록(box=all) · 검색 · 알림 대상 · 집계는 docVisibility를 WHERE로 옮기고, 상세 · 직접 주소는 canUserSeeDoc으로 판정한다(둘이 같다 — 시험).
 * 볼 수 없는 문서의 응답은 문서 종류마다 404 NOT_FOUND 하나(@neodb/domain APPR_HIDDEN_ERROR).
 *
 * SQL 대응(202가 만든다 — appr.documents d):
 *   reqIs → d.req = $u · histHas → exists(doc_history h where h.doc_id = d.id and h.who = $u) · ccHas → $u = any(d.cc)
 *   types → d.type = any($) · steps → d.step = any($) · systems 'known' → d.system_code is not null · 배열 → d.system_code = any($)
 *   areas → d.area = any($) · lineHas → $s = any(d.line) · reqNot → d.req <> all($)
 *   lastApproverNot{step, ids} → 그 단계의 마지막 승인 이력(act = 'approve', at 최신)의 who · for_id가 ids에 없음(없으면 참)
 * 시스템은 신청 당시 스냅샷(d.system_code = ApprovalDoc.sysAt.code). 스냅샷이 없는 옛 문서만 영역 → 시스템으로 본다(평가 함수의 systemOfArea).
 */
export interface VisClause {
  reqIs?: string;
  histHas?: string;
  ccHas?: string;
  types?: DocType[];
  steps?: Step[];
  /** 모델 문서 시스템 — 'known' = 시스템을 아는 문서 전부(담당 ‘전체’), 배열 = 그 코드만 */
  systems?: 'known' | string[];
  areas?: string[];
  lineHas?: LineStep;
  reqNot?: string[];
  lastApproverNot?: Array<{ step: 'da' | 'biz'; ids: string[] }>;
}

/** none = 아무 문서도 못 봄(중지 · 기한 만료 · 로그인 없음) · some = 조건 중 하나라도 맞으면 본다 */
export type DocVisibility = { kind: 'none' } | { kind: 'some'; any: VisClause[] };

const REVIEW: Step[] = ['da', 'biz', 'final'];
const DONE: Step[] = ['done', 'rejected', 'withdrawn'];

const usable = (u: Actor | undefined, today: string): u is Actor => !!u && u.status !== 'stopped' && !expired(u, today);
const hasRole = (u: Actor, pid: PermId) => permOf(pid).roles.some((r) => r !== '*' && u.roles.includes(r));
const sysScope = (u: Actor): 'known' | string[] => (u.systems.includes(ALL_SYSTEMS) ? 'known' : [...u.systems]);

/** 결재 권한(sys 범위) — 사전 문서는 기관 전체, 모델 문서는 담당 시스템. 역할 없음 · 임시 비밀번호면 null */
function sysPermScope(u: Actor, pid: 'appr.da' | 'appr.final'): VisClause[] | null {
  if (!hasRole(u, pid) || u.pwTemp) return null;
  return [{ types: ['dict'] }, { types: ['model'], systems: sysScope(u) }];
}

/** 업무 검토(area 범위) — 모델 문서 · 할당 영역 · 담당 시스템 */
function bizScope(u: Actor): VisClause | null {
  if (!hasRole(u, 'appr.biz') || u.pwTemp) return null;
  return { types: ['model'], areas: [...(u.areas ?? [])], systems: sysScope(u) };
}

const meetSys = (a: VisClause['systems'], b: VisClause['systems']): VisClause['systems'] => {
  if (a === undefined) return b;
  if (b === undefined || b === 'known') return a;
  if (a === 'known') return b;
  return a.filter((x) => b.includes(x));
};

/** 두 조건을 모두 만족 — 배열 칸은 교집합, 제외 칸은 합집합 */
function both(a: VisClause, b: VisClause): VisClause {
  const out: VisClause = { ...a, ...b };
  if (a.types && b.types) out.types = a.types.filter((x) => b.types!.includes(x));
  if (a.areas && b.areas) out.areas = a.areas.filter((x) => b.areas!.includes(x));
  const s = meetSys(a.systems, b.systems);
  if (s !== undefined) out.systems = s;
  if (a.reqNot || b.reqNot) out.reqNot = [...new Set([...(a.reqNot ?? []), ...(b.reqNot ?? [])])];
  if (a.lastApproverNot || b.lastApproverNot) out.lastApproverNot = [...(a.lastApproverNot ?? []), ...(b.lastApproverNot ?? [])];
  return out;
}

const possible = (c: VisClause) => !(c.types?.length === 0 || c.areas?.length === 0 || (Array.isArray(c.systems) && c.systems.length === 0));

/** 사용자 → 볼 수 있는 문서 조건(canUserSeeDoc과 같은 답) */
export function docVisibility(ctx: RulesCtx, u: Actor | undefined): DocVisibility {
  if (!usable(u, ctx.today)) return { kind: 'none' };
  const any: VisClause[] = [{ reqIs: u.id }, { histHas: u.id }];

  // 결재선 위(onLine) — 단계와 상관없이(결재 중 · 끝난 문서 모두)
  const da = sysPermScope(u, 'appr.da');
  if (da) any.push(...da);
  const fin = sysPermScope(u, 'appr.final');
  if (fin) {
    any.push(...fin.map((c) => ({ ...c, lineHas: 'final' as const })));
    // 지금 단계를 직접 처리(canUserAct) — 결재선에 final이 없는데 단계가 final인 문서까지 같은 답이 되도록 독립성 조건과 함께
    any.push(...fin.map((c) => both(c, { steps: ['final'], reqNot: [u.id], lastApproverNot: [{ step: 'da', ids: [u.id] }, { step: 'biz', ids: [u.id] }] })));
  }
  const biz = bizScope(u);
  if (biz) {
    any.push({ ...biz, lineHas: 'biz' });
    any.push(both(biz, { steps: ['biz'], reqNot: [u.id], lastApproverNot: [{ step: 'da', ids: [u.id] }] }));
  }

  // 대리(위임) — 지금 단계만, 원 담당자가 직접 처리할 수 있는 문서(자기 승인 정책 · 독립성 포함). 대리인도 같은 결재 역할 · 임시 비밀번호 아님
  if (!u.pwTemp) {
    // 대리 자격(delegAgentFits — 내부 · 조회 범위가 원 담당자 담당을 덮음)을 상세 · 대리 실행과 같이 본다(TP4201-R01)
    for (const x of fitDelegatorsOf(ctx, u)) {
      if (u.roles.includes('da')) {
        for (const c of sysPermScope(x, 'appr.da') ?? []) {
          any.push(both(c, { steps: ['da'], reqNot: [u.id, ...(ctx.org.selfAppr === false ? [x.id] : [])] }));
        }
      }
      const xb = bizScope(x);
      if (u.roles.includes('biz') && biz && xb) {
        any.push(both(both(biz, xb), { steps: ['biz'], reqNot: [u.id, x.id], lastApproverNot: [{ step: 'da', ids: [u.id, x.id] }] }));
      }
      if (u.roles.includes('owner')) {
        for (const c of sysPermScope(x, 'appr.final') ?? []) {
          any.push(both(c, { steps: ['final'], reqNot: [u.id, x.id], lastApproverNot: [{ step: 'da', ids: [u.id, x.id] }, { step: 'biz', ids: [u.id, x.id] }] }));
        }
      }
    }
  }

  // 끝난 문서 — 끝난 결재 보기(조회 범위) · 참조자
  if (hasRole(u, 'appr.viewall')) {
    any.push({ steps: DONE, types: ['dict'] });
    any.push(viewScopeOf(u) === 'org' ? { steps: DONE, types: ['model'] } : { steps: DONE, types: ['model'], systems: sysScope(u) });
  }
  any.push({ steps: DONE, ccHas: u.id });
  return { kind: 'some', any: any.filter(possible) };
}

function lineOf(d: ApprovalDoc, s: LineStep): boolean {
  return (d.line ?? (s === 'biz' ? [] : ['da', 'final'])).includes(s);
}

function clauseMatch(c: VisClause, d: ApprovalDoc, sys: string | null): boolean {
  if (c.reqIs !== undefined && d.req !== c.reqIs) return false;
  if (c.histHas !== undefined && !(d.hist ?? []).some((h) => h.whoId === c.histHas)) return false;
  if (c.ccHas !== undefined && !(d.cc ?? []).includes(c.ccHas)) return false;
  if (c.types && !c.types.includes(d.type)) return false;
  if (c.steps && !c.steps.includes(d.step)) return false;
  if (c.systems !== undefined && (sys === null || (c.systems !== 'known' && !c.systems.includes(sys)))) return false;
  if (c.areas && !(d.area && c.areas.includes(d.area))) return false;
  if (c.lineHas && !lineOf(d, c.lineHas)) return false;
  if (c.reqNot && c.reqNot.includes(d.req)) return false;
  for (const l of c.lastApproverNot ?? []) {
    const ids = l.step === 'da' ? daIds(d) : bizIds(d);
    if (ids.some((i) => l.ids.includes(i))) return false;
  }
  return true;
}

/** 조건 평가(메모리) — SQL 필터와 같은 의미. 시스템 = 스냅샷(sysAt) 또는 영역 → 시스템 */
export function docMatchesVisibility(v: DocVisibility, d: ApprovalDoc, systemOfArea: (area: string) => string | null): boolean {
  if (v.kind === 'none') return false;
  const sys = d.sysAt?.code ?? (d.area ? systemOfArea(d.area) : null);
  return v.any.some((c) => clauseMatch(c, d, sys));
}

/** 결재 중 단계인가(SQL steps 조건용 상수) */
export const APPR_VIS_REVIEW_STEPS: readonly Step[] = REVIEW;

/**
 * 결재 정책(MD-41) → RulesCtx.org. 기관 정책 행(appr.org_policies 최신 판 — 없으면 기본) + 시스템별 모델 최종 승인(catalog.systems.final_model).
 * OrgPolicy.finalModel은 꺼진 시스템만 false로 둔다(없으면 사용 — lineFor).
 */
export function orgPolicyOf(policy: ApprovalPolicy | undefined, systems: ReadonlyArray<{ code: string; finalModel: boolean }>): OrgPolicy {
  const p = policy ?? DEFAULT_APPROVAL_POLICY;
  return {
    finalDict: p.finalDict,
    selfAppr: p.selfAppr,
    finalModel: Object.fromEntries(systems.filter((s) => !s.finalModel).map((s) => [s.code, false])),
  };
}
