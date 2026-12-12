/**
 * 판정 문맥 조립(F-999 · T-P4-001) — DB에서 읽은 행을 판정 입력으로 바꾸는 순수 함수. 읽기는 @neodb/db judge-ctx(loadJudgeOrgRows ·
 * loadJudgeActors · loadJudgeBaseRows)가 하고, apps/api(approvals.sql loadRulesCtx · dict-check.ctx loadCheckBase)와
 * apps/worker(dict-batch-ctx loadRulesCtx · loadBase)가 같은 조립을 이 함수로 쓴다(앱끼리 가져올 수 없어 두 벌이던 것 — F-999).
 * ‘오늘’은 부르는 쪽이 준다(api는 기관 날짜 todayStr, worker는 같은 값을 넘기면 된다 — 두 벌일 때 UTC 날짜로 어긋나 있었다).
 */
import type { Actor, ApprovalPolicy, CheckClass, CheckDictEntry, CheckGroup, CheckType } from '@neodb/domain';
import type { RulesCtx } from './access.js';
import { orgPolicyOf } from './appr-visibility.js';

/** 결재 정책 · 시스템(모델 최종 승인) · 영역 → 시스템 — RulesCtx의 기관 몫 */
export interface JudgeOrgRows {
  /** 지금 결재 정책(최신 판) — 없으면 기본(@neodb/domain DEFAULT_APPROVAL_POLICY) */
  policy: ApprovalPolicy | undefined;
  /** 지운 시스템 제외 */
  systems: ReadonlyArray<{ code: string; finalModel: boolean }>;
  areas: ReadonlyArray<{ id: string; systemCode: string }>;
}

/** RulesCtx + 사용자 id → 사용자 — canUser · canUserSeeDoc · 결재 후보 판정이 쓰는 문맥 */
export function rulesCtxFrom<U extends Actor>(today: string, org: JudgeOrgRows, users: readonly U[]): { ctx: RulesCtx; users: Map<string, U> } {
  const areaSys = new Map(org.areas.map((a) => [a.id, a.systemCode]));
  const ctx: RulesCtx = { today, org: orgPolicyOf(org.policy, org.systems), users, systemOfArea: (a) => areaSys.get(a) ?? null };
  return { ctx, users: new Map(users.map((u) => [u.id, u])) };
}

/** 이름과 상관없는 검사 입력의 DB 행 — 단어 · 도메인 전부(id 순) · 도메인분류(연결 형식단어) · 그룹 · 논리 타입 · 시스템 이름 */
export interface JudgeBaseRows {
  words: ReadonlyArray<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; isFormat: boolean; cls: string | null; eng: string; description: string }>;
  domains: ReadonlyArray<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; description: string; dataType: string; length: number | null; allowed: string }>;
  classes: ReadonlyArray<CheckClass & { id: string }>;
  groups: readonly CheckGroup[];
  types: readonly CheckType[];
  systems: ReadonlyArray<{ code: string; name: string }>;
}

/** 검사 바탕 — 사전 항목(단어 · 도메인) · 분류 · 그룹 · 타입 · 시스템 이름(dict-check.ctx loadCheckBase와 같은 모양) */
export function checkBaseFrom(r: JudgeBaseRows): { dict: CheckDictEntry[]; classes: Array<CheckClass & { id: string }>; groups: CheckGroup[]; types: CheckType[]; sysName: Record<string, string> } {
  const dict: CheckDictEntry[] = [
    ...r.words.map((w): CheckDictEntry => ({ id: w.id, kind: 'word', name: w.name, abbr: w.abbr, ver: w.ver, status: w.status, syn: w.syn, forbid: w.forbid, isFormat: w.isFormat, ...(w.cls ? { cls: w.cls } : {}) })),
    // 타입 · 길이 · 허용값 — 코드값 검사(T-P3-901)
    ...r.domains.map((d): CheckDictEntry => ({ id: d.id, kind: 'domain', name: d.name, abbr: d.abbr, ver: d.ver, status: d.status, dataType: d.dataType, length: d.length, allowed: d.allowed })),
  ];
  return {
    dict,
    classes: r.classes.map((c) => ({ id: c.id, name: c.name, fw: c.fw, group: c.group, active: c.active })),
    groups: r.groups.map((g) => ({ id: g.id, name: g.name, active: g.active })),
    types: r.types.map((t) => ({ ...t })),
    sysName: Object.fromEntries(r.systems.map((s) => [s.code, s.name])),
  };
}
