// 결재 중(review) 버전의 열람 판정(§13.2 · T-P2-602c) — 결재 중 = 신청자 · 결재선만(@neodb/rules canUserSeeDoc).
// 판정 입력은 api approvals.sql.ts loadRulesCtx · loadUsers · toApprovalDoc(605 로더)와 같은 꼴로 DB에서 매번 다시 읽는다 — 사용자(역할 · 담당 시스템 · 할당 업무 영역 areas),
// 결재 정책 · 시스템별 모델 최종 승인, 영역 → 시스템, 그 버전의 결재 중 모델 문서 + 이력. collab은 api 코드를 가져오지 않으므로 SQL을 옮겼다(중복 — 보고에 공용화 제안).
// 문서를 찾지 못하면 아무도 볼 수 없다(fail closed — 신청자도). 판정은 메모리(canSeeReview), 읽기는 loadReviewWorld.
import type { Pool } from 'pg';
import { apprActLabel, type Actor, type ApprHistAct, type ApprovalDoc, type DocHistoryEntry, type LineStep, type Role, type Step } from '@neodb/domain';
import { canUserSeeDoc, orgPolicyOf, type RulesCtx } from '@neodb/rules';

export interface ReviewWorld {
  ctx: RulesCtx;
  users: Map<string, Actor>;
  /** 그 버전의 결재 중 모델 문서(없으면 null — 아무도 볼 수 없음) */
  doc: ApprovalDoc | null;
}

/** 이 사용자가 결재 중 버전을 볼 수 있는가 — 신청자 · 결재선(지금 처리할 수 있거나 이미 처리함) */
export function canSeeReview(w: ReviewWorld, userId: string): boolean {
  if (w.doc === null) return false;
  return canUserSeeDoc(w.ctx, w.users.get(userId), w.doc);
}

const REVIEW_STEPS: readonly Step[] = ['da', 'biz', 'final'];

export type HistRow = { step: Step; act: ApprHistAct | 'submit'; who: string; for_id: string | null; self: boolean };
export const histEntry = (h: HistRow): DocHistoryEntry => ({
  step: h.step,
  act: h.act === 'submit' ? '신청' : apprActLabel(h.step, h.act),
  whoId: h.who,
  ...(h.for_id ? { forId: h.for_id } : {}),
  ...(h.self ? { self: true } : {}),
});

/** 열람 판정 문맥(문서와 상관없는 것 — 사용자 · 정책 · 시스템 · 영역). rows = 매개변수 없는 문장을 실행(부르는 쪽 연결 · 트랜잭션 하나에서) */
export async function loadRulesWorld(rows: (text: string) => Promise<Record<string, unknown>[]>, today: string): Promise<Omit<ReviewWorld, 'doc'>> {
  const users = await rows(`select u.id, u.name, u.status, u.kind, to_char(u.until, 'YYYY-MM-DD') as until, u.view_scope, u.pw_temp,
      coalesce((select array_agg(r.role order by r.role) from iam.user_roles r where r.user_id = u.id), '{}') as roles,
      coalesce((select array_agg(y.system_code order by y.system_code) from iam.user_systems y where y.user_id = u.id), '{}') as systems,
      coalesce((select array_agg(a.area_id::text order by a.area_id) from iam.user_areas a where a.user_id = u.id), '{}') as areas
    from iam.users u`);
  const systems = await rows(`select code, final_model from catalog.systems where deleted_at is null`);
  const areas = await rows(`select id, system_code from catalog.areas`);
  const [pol] = await rows(`select ver, final_dict, self_appr from appr.org_policies order by ver desc limit 1`);
  const policy = pol ? { ver: Number(pol.ver), finalDict: pol.final_dict as boolean, selfAppr: pol.self_appr as boolean } : undefined;
  const list: Actor[] = users.map((u) => ({
    id: u.id as string, name: u.name as string, roles: u.roles as Role[], systems: u.systems as string[], areas: u.areas as string[],
    status: u.status as Actor['status'], kind: u.kind as Actor['kind'], until: (u.until as string | null) ?? undefined,
    viewScope: (u.view_scope as Actor['viewScope'] | null) ?? undefined, pwTemp: u.pw_temp as boolean,
  }));
  const areaSys = new Map(areas.map((a) => [a.id as string, a.system_code as string]));
  const ctx: RulesCtx = {
    today,
    org: orgPolicyOf(policy, systems.map((s) => ({ code: s.code as string, finalModel: s.final_model as boolean }))),
    users: list,
    systemOfArea: (a) => areaSys.get(a) ?? null,
  };
  return { ctx, users: new Map(list.map((u) => [u.id, u])) };
}

/** 판정 입력을 연결 하나 · 읽기 트랜잭션 하나(같은 스냅샷)로 읽는다 — 정책도 같은 연결에서(TP2602c-02: 풀 연결을 쥔 채 다른 연결을 기다리지 않는다) */
export async function loadReviewWorld(pool: Pool, areaId: string, ver: number, today: string): Promise<ReviewWorld> {
  const c = await pool.connect();
  try {
    await c.query('begin isolation level repeatable read read only');
    const world = await loadRulesWorld(async (text) => (await c.query(text)).rows as Record<string, unknown>[], today);
    const docs = await c.query(`select id, type, step, line, system_code, req, cc, area from appr.documents
        where type = 'model' and area = $1 and model_ver = $2 and step = any($3::text[]) order by created_at desc, id desc limit 1`, [areaId, ver, REVIEW_STEPS]);
    const d = docs.rows[0] as { id: string; type: 'model'; step: Step; line: LineStep[]; system_code: string | null; req: string; cc: string[]; area: string | null } | undefined;
    const hist = d ? await c.query(`select step, act, who, for_id, self from appr.doc_history where doc_id = $1 order by at, id`, [d.id]) : { rows: [] };
    await c.query('commit');
    const doc: ApprovalDoc | null = d ? {
      id: d.id, type: d.type, step: d.step, req: d.req, cc: [...d.cc], line: [...d.line],
      ...(d.area ? { area: d.area } : {}),
      ...(d.system_code ? { sysAt: { code: d.system_code } } : {}),
      hist: (hist.rows as HistRow[]).map(histEntry),
    } as ApprovalDoc : null;
    return { ...world, doc };
  } catch (e) {
    await c.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}
